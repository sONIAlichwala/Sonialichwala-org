-- =====================================================================
-- MagazynDuo — Migracja 001: Pełny schemat bazy danych, indeksy, RLS i RPC
-- Kompatybilna z PostgreSQL 15+ (Supabase)
-- =====================================================================

-- 1. Rozszerzenia (w Supabase zwykle lądują w schemacie "extensions")
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS unaccent WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA extensions;

-- 2. Funkcja normalizacji tekstu polskiego (bez znaków diakrytycznych, małe litery)
CREATE OR REPLACE FUNCTION public.normalize_pl_text(p_text text)
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path = public, extensions
AS $$
BEGIN
  IF p_text IS NULL THEN
    RETURN '';
  END IF;
  RETURN lower(
    regexp_replace(
      trim(extensions.unaccent(replace(replace(p_text, 'ł', 'l'), 'Ł', 'L'))),
      '\s+',
      ' ',
      'g'
    )
  );
END;
$$;

-- 3. Typy wyliczeniowe (ENUM)
DO $$ BEGIN
  CREATE TYPE public.user_role AS ENUM ('admin', 'editor', 'viewer');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.box_status AS ENUM ('open', 'full', 'archived');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.item_condition AS ENUM ('new', 'like_new', 'used', 'damaged', 'for_parts');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.sale_status AS ENUM ('available', 'reserved', 'sold');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.embedding_state AS ENUM ('pending', 'ready', 'failed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 4. Funkcja pomocnicza do aktualizacji updated_at
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 5. Profile użytkowników i zaproszenia
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  full_name text,
  role public.user_role NOT NULL DEFAULT 'viewer',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  role public.user_role NOT NULL DEFAULT 'editor',
  token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  invited_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  accepted_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '14 days'),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT invitations_email_lower CHECK (email = lower(email))
);

CREATE INDEX IF NOT EXISTS idx_invitations_email ON public.invitations (email);

-- Automatyczne tworzenie profilu po rejestracji / akceptacji zaproszenia
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_invite record;
  v_role public.user_role := 'viewer';
  v_has_profiles boolean;
  v_email text;
BEGIN
  v_email := lower(COALESCE(NEW.email, ''));

  SELECT * INTO v_invite
  FROM public.invitations
  WHERE email = v_email
    AND accepted_at IS NULL
    AND expires_at > now()
  ORDER BY created_at DESC
  LIMIT 1;

  SELECT EXISTS (SELECT 1 FROM public.profiles) INTO v_has_profiles;

  IF v_invite.id IS NOT NULL THEN
    v_role := v_invite.role;
    UPDATE public.invitations SET accepted_at = now() WHERE id = v_invite.id;
  ELSIF NOT v_has_profiles THEN
    -- Pierwsze konto w świeżej instancji automatycznie otrzymuje rolę administratora
    v_role := 'admin';
  ELSE
    v_role := 'viewer';
  END IF;

  INSERT INTO public.profiles (id, email, full_name, role, is_active)
  VALUES (
    NEW.id,
    v_email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(v_email, '@', 1)),
    v_role,
    true
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Pomocniki ról (SECURITY DEFINER żeby uniknąć rekurencji RLS)
CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS public.user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.profiles
  WHERE id = auth.uid() AND is_active = true
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.is_active_member()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND is_active = true
  );
$$;

CREATE OR REPLACE FUNCTION public.can_edit()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND is_active = true AND role IN ('admin', 'editor')
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid() AND is_active = true AND role = 'admin'
  );
$$;

-- 6. Magazyny (dokładnie dwa niezależne)
CREATE TABLE IF NOT EXISTS public.warehouses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (code IN ('general', 'sales')),
  name text NOT NULL,
  description text,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.warehouses (code, name, description)
VALUES
  ('general', 'Magazyn ogólny', 'Narzędzia, kable, przedłużacze, elektronika, wyposażenie i materiały nieprzeznaczone bezpośrednio na sprzedaż.'),
  ('sales', 'Magazyn na sprzedaż', 'Przedmioty wystawiane lub przeznaczone do sprzedaży z ewidencją cen i statusu.')
ON CONFLICT (code) DO NOTHING;

-- 7. Lokalizacje fizyczne (nieobowiązkowe, definiowane przez użytkownika)
CREATE TABLE IF NOT EXISTS public.locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
  room text,
  rack text,
  shelf text,
  position text,
  custom_label text,
  description text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT locations_at_least_one_field CHECK (
    COALESCE(NULLIF(trim(room), ''), NULLIF(trim(rack), ''), NULLIF(trim(shelf), ''), NULLIF(trim(position), ''), NULLIF(trim(custom_label), '')) IS NOT NULL
  )
);

CREATE INDEX IF NOT EXISTS idx_locations_warehouse ON public.locations (warehouse_id);

DROP TRIGGER IF EXISTS trg_locations_updated_at ON public.locations;
CREATE TRIGGER trg_locations_updated_at
  BEFORE UPDATE ON public.locations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 8. Kategorie (opcjonalne)
CREATE TABLE IF NOT EXISTS public.categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  slug text NOT NULL UNIQUE,
  icon text NOT NULL DEFAULT 'tag',
  color text NOT NULL DEFAULT '#0f766e',
  keywords text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.categories (name, slug, icon, color, keywords)
VALUES
  ('Kable i przewody', 'kable-i-przewody', 'cable', '#0284c7', ARRAY['kabel','przedluzacz','przewod','hdmi','usb','zasilajacy','listwa','ethernet','lan','audio','jack','xlr','cinch','adapter','przejsciowka','ladowarka','wtyczka','gniazdo']),
  ('Elektronarzędzia', 'elektronarzedzia', 'drill', '#d97706', ARRAY['wiertarka','wkretarka','szlifierka','pila','mlotowiertarka','wyrzynarka','opalarka','frezarka','bosch','makita','dewalt','bateria','akumulator','lutownica']),
  ('Narzędzia', 'narzedzia', 'wrench', '#ea580c', ARRAY['klucz','srubokret','wkretak','mlotek','kombinerki','szczypce','miara','poziomica','noz','nasadka','grzechotka','imbus','torx','tasma','klej','zestaw narzedzi']),
  ('Elektronika', 'elektronika', 'cpu', '#7c3aed', ARRAY['router','switch','monitor','telewizor','telefon','tablet','laptop','glosnik','sluchawki','kamera','aparat','czujnik','arduino','raspberry','zasilacz','bateria','powerbank','modul','plyta','dysk','pendrive']),
  ('Oświetlenie', 'oswietlenie', 'lightbulb', '#ca8a04', ARRAY['lampka','lampa','led','zarowka','reflektor','latarka','tasma led','kinkiet','zyrandol','oprawa','halogen','swietlowka','statyw']),
  ('Akcesoria', 'akcesoria', 'package', '#0d9488', ARRAY['etui','pokrowiec','uchwyt','torba','walizka','pasek','klips','stojak','statyw','organizery','taśma','etikiety','pilot','akcesoria']),
  ('Części i materiały', 'czesci-i-materialy', 'layers', '#475569', ARRAY['sruba','sruby','nakretka','podkladka','wkrety','kolki','gwozdzie','rura','uszczelka','bezpiecznik','rezystor','kondensator','trytytka','opaska','silikon','farba','smar','olej','filtr']),
  ('Wyposażenie', 'wyposazenie', 'box', '#059669', ARRAY['regal','krzeslo','biurko','stol','przedluzacz biurkowy','karton','pojemnik','skrzynia','drabina','wozek','namiot','kuchenka','czujnik dymu','wentylator','grzejnik']),
  ('Inne', 'inne', 'tag', '#64748b', ARRAY['inne','rozne','misc'])
ON CONFLICT (slug) DO NOTHING;

-- 9. Sekwencja i tabela paczek
CREATE SEQUENCE IF NOT EXISTS public.box_number_seq START WITH 1001 INCREMENT BY 1 NO MAXVALUE;

CREATE TABLE IF NOT EXISTS public.boxes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
  box_number integer NOT NULL UNIQUE DEFAULT nextval('public.box_number_seq'),
  qr_token uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  name text NOT NULL,
  name_normalized text NOT NULL DEFAULT '',
  description text,
  status public.box_status NOT NULL DEFAULT 'open',
  location_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  max_items integer CHECK (max_items IS NULL OR max_items > 0),
  width_cm numeric(8,2) CHECK (width_cm IS NULL OR width_cm > 0),
  height_cm numeric(8,2) CHECK (height_cm IS NULL OR height_cm > 0),
  depth_cm numeric(8,2) CHECK (depth_cm IS NULL OR depth_cm > 0),
  photo_path text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_boxes_warehouse ON public.boxes (warehouse_id);
CREATE INDEX IF NOT EXISTS idx_boxes_status ON public.boxes (status);
CREATE INDEX IF NOT EXISTS idx_boxes_location ON public.boxes (location_id);
CREATE INDEX IF NOT EXISTS idx_boxes_name_trgm ON public.boxes USING gin (name_normalized extensions.gin_trgm_ops);

CREATE OR REPLACE FUNCTION public.boxes_before_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
BEGIN
  NEW.name := trim(NEW.name);
  NEW.name_normalized := public.normalize_pl_text(NEW.name || ' ' || COALESCE(NEW.description, ''));

  IF NEW.location_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.locations l
      WHERE l.id = NEW.location_id AND l.warehouse_id = NEW.warehouse_id
    ) THEN
      RAISE EXCEPTION 'Lokalizacja musi należeć do tego samego magazynu co paczka.';
    END IF;
  END IF;

  -- Tylko administrator może ponownie otworzyć paczkę pełną lub zarchiwizowaną
  IF TG_OP = 'UPDATE' AND OLD.status IN ('full', 'archived') AND NEW.status = 'open' THEN
    IF auth.uid() IS NOT NULL AND NOT public.is_admin() THEN
      RAISE EXCEPTION 'Tylko administrator może ponownie otworzyć paczkę pełną lub zarchiwizowaną.';
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_boxes_before_write ON public.boxes;
CREATE TRIGGER trg_boxes_before_write
  BEFORE INSERT OR UPDATE ON public.boxes
  FOR EACH ROW EXECUTE FUNCTION public.boxes_before_write();

-- 10. Tabela przedmiotów
CREATE TABLE IF NOT EXISTS public.items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  warehouse_id uuid NOT NULL REFERENCES public.warehouses(id) ON DELETE RESTRICT,
  box_id uuid REFERENCES public.boxes(id) ON DELETE SET NULL,
  location_id uuid REFERENCES public.locations(id) ON DELETE SET NULL,
  category_id uuid REFERENCES public.categories(id) ON DELETE SET NULL,
  name text NOT NULL CHECK (length(trim(name)) > 0),
  name_normalized text NOT NULL DEFAULT '',
  search_text_normalized text NOT NULL DEFAULT '',
  description text,
  quantity integer NOT NULL DEFAULT 1 CHECK (quantity >= 0),
  specs jsonb NOT NULL DEFAULT '{}'::jsonb,
  width_cm numeric(8,2) CHECK (width_cm IS NULL OR width_cm > 0),
  height_cm numeric(8,2) CHECK (height_cm IS NULL OR height_cm > 0),
  depth_cm numeric(8,2) CHECK (depth_cm IS NULL OR depth_cm > 0),
  notes text,
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_items_warehouse ON public.items (warehouse_id);
CREATE INDEX IF NOT EXISTS idx_items_box ON public.items (box_id);
CREATE INDEX IF NOT EXISTS idx_items_location ON public.items (location_id);
CREATE INDEX IF NOT EXISTS idx_items_category ON public.items (category_id);
CREATE INDEX IF NOT EXISTS idx_items_created_at ON public.items (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_items_name_trgm ON public.items USING gin (name_normalized extensions.gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_items_search_trgm ON public.items USING gin (search_text_normalized extensions.gin_trgm_ops);

CREATE OR REPLACE FUNCTION public.items_before_write()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
DECLARE
  v_box record;
  v_specs_text text := '';
BEGIN
  NEW.name := trim(NEW.name);

  IF NEW.specs IS NOT NULL AND jsonb_typeof(NEW.specs) = 'object' THEN
    SELECT COALESCE(string_agg(k || ' ' || (NEW.specs ->> k), ' '), '')
    INTO v_specs_text
    FROM jsonb_object_keys(NEW.specs) AS k;
  END IF;

  NEW.name_normalized := public.normalize_pl_text(NEW.name);
  NEW.search_text_normalized := public.normalize_pl_text(
    NEW.name || ' ' || COALESCE(NEW.description, '') || ' ' || COALESCE(NEW.notes, '') || ' ' || v_specs_text
  );

  -- Walidacja spójności lokalizacji fizycznej
  IF NEW.location_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.locations l
      WHERE l.id = NEW.location_id AND l.warehouse_id = NEW.warehouse_id
    ) THEN
      RAISE EXCEPTION 'Wybrana lokalizacja nie należy do tego magazynu.';
    END IF;
  END IF;

  -- Walidacja paczki (musi należeć do tego samego magazynu + nie pozwala na dodawanie do pełnej/zarchiwizowanej)
  IF NEW.box_id IS NOT NULL THEN
    SELECT id, warehouse_id, status, box_number, max_items INTO v_box
    FROM public.boxes
    WHERE id = NEW.box_id
    FOR SHARE;

    IF v_box.id IS NULL THEN
      RAISE EXCEPTION 'Wybrana paczka nie istnieje.';
    END IF;

    IF v_box.warehouse_id <> NEW.warehouse_id THEN
      RAISE EXCEPTION 'Paczka #% należy do innego magazynu. Najpierw przenieś przedmiot lub wybierz paczkę z docelowego magazynu.', v_box.box_number;
    END IF;

    -- Blokuj dodanie nowego przedmiotu lub przeniesienie do paczki pełnej/zarchiwizowanej
    IF TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND NEW.box_id IS DISTINCT FROM OLD.box_id) THEN
      IF v_box.status = 'full' THEN
        RAISE EXCEPTION 'Paczka #% jest oznaczona jako PEŁNA. Nie można dodać kolejnego przedmiotu.', v_box.box_number;
      ELSIF v_box.status = 'archived' THEN
        RAISE EXCEPTION 'Paczka #% jest ZARCHIWIZOWANA. Administrator musi ją najpierw ponownie otworzyć.', v_box.box_number;
      END IF;
    END IF;
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_items_before_write ON public.items;
CREATE TRIGGER trg_items_before_write
  BEFORE INSERT OR UPDATE ON public.items
  FOR EACH ROW EXECUTE FUNCTION public.items_before_write();

-- 11. Dane sprzedażowe (wydzielona tabela dla magazynu na sprzedaż)
CREATE TABLE IF NOT EXISTS public.sales_data (
  item_id uuid PRIMARY KEY REFERENCES public.items(id) ON DELETE CASCADE,
  purchase_price numeric(12,2) CHECK (purchase_price IS NULL OR purchase_price >= 0),
  sale_price numeric(12,2) CHECK (sale_price IS NULL OR sale_price >= 0),
  currency text NOT NULL DEFAULT 'PLN',
  condition public.item_condition NOT NULL DEFAULT 'used',
  sale_status public.sale_status NOT NULL DEFAULT 'available',
  sales_notes text,
  sold_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sales_data_status ON public.sales_data (sale_status);
CREATE INDEX IF NOT EXISTS idx_sales_data_price ON public.sales_data (sale_price);

CREATE OR REPLACE FUNCTION public.sales_data_before_write()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.sale_status = 'sold' AND NEW.sold_at IS NULL THEN
    NEW.sold_at := now();
  ELSIF NEW.sale_status <> 'sold' THEN
    NEW.sold_at := NULL;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sales_data_before_write ON public.sales_data;
CREATE TRIGGER trg_sales_data_before_write
  BEFORE INSERT OR UPDATE ON public.sales_data
  FOR EACH ROW EXECUTE FUNCTION public.sales_data_before_write();

-- 12. Zdjęcia przedmiotów + embeddingi AI (vector 512) + opcjonalny deskryptor lokalny
CREATE TABLE IF NOT EXISTS public.item_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id uuid NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
  storage_path text NOT NULL,
  is_primary boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  embedding extensions.vector(512),
  embedding_model text,
  embedding_status public.embedding_state NOT NULL DEFAULT 'pending',
  embedding_error text,
  visual_fingerprint real[],
  created_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_item_photos_item ON public.item_photos (item_id);
CREATE INDEX IF NOT EXISTS idx_item_photos_embedding_status ON public.item_photos (embedding_status);
-- Indeks HNSW dla szybkiego porównywania wektorowego obrazów (cosinus)
CREATE INDEX IF NOT EXISTS idx_item_photos_embedding_hnsw
  ON public.item_photos USING hnsw (embedding extensions.vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

-- Pomocnicza funkcja obliczająca cosinus dla lokalnego wektora cech wizualnych (real[])
CREATE OR REPLACE FUNCTION public.cosine_similarity_real(a real[], b real[])
RETURNS double precision
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v_len int;
  v_dot double precision := 0;
  v_norm_a double precision := 0;
  v_norm_b double precision := 0;
  i int;
BEGIN
  IF a IS NULL OR b IS NULL THEN
    RETURN 0;
  END IF;
  v_len := LEAST(array_length(a, 1), array_length(b, 1));
  IF v_len IS NULL OR v_len = 0 THEN
    RETURN 0;
  END IF;
  FOR i IN 1..v_len LOOP
    v_dot := v_dot + (a[i]::double precision * b[i]::double precision);
    v_norm_a := v_norm_a + (a[i]::double precision * a[i]::double precision);
    v_norm_b := v_norm_b + (b[i]::double precision * b[i]::double precision);
  END LOOP;
  IF v_norm_a = 0 OR v_norm_b = 0 THEN
    RETURN 0;
  END IF;
  RETURN v_dot / (sqrt(v_norm_a) * sqrt(v_norm_b));
END;
$$;

-- =====================================================================
-- 13. ROW LEVEL SECURITY (RLS)
-- =====================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.warehouses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boxes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales_data ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.item_photos ENABLE ROW LEVEL SECURITY;

-- Profiles
DROP POLICY IF EXISTS profiles_select_member ON public.profiles;
CREATE POLICY profiles_select_member ON public.profiles
  FOR SELECT TO authenticated
  USING (public.is_active_member() OR id = auth.uid());

DROP POLICY IF EXISTS profiles_update_self_or_admin ON public.profiles;
CREATE POLICY profiles_update_self_or_admin ON public.profiles
  FOR UPDATE TO authenticated
  USING (id = auth.uid() OR public.is_admin())
  WITH CHECK (
    public.is_admin()
    OR (
      id = auth.uid()
      AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid())
      AND is_active = (SELECT p.is_active FROM public.profiles p WHERE p.id = auth.uid())
    )
  );

-- Invitations (tylko admin)
DROP POLICY IF EXISTS invitations_admin_all ON public.invitations;
CREATE POLICY invitations_admin_all ON public.invitations
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Warehouses (odczyt dla aktywnych, brak ręcznego kasowania)
DROP POLICY IF EXISTS warehouses_select_member ON public.warehouses;
CREATE POLICY warehouses_select_member ON public.warehouses
  FOR SELECT TO authenticated
  USING (public.is_active_member());

-- Locations
DROP POLICY IF EXISTS locations_select_member ON public.locations;
CREATE POLICY locations_select_member ON public.locations
  FOR SELECT TO authenticated USING (public.is_active_member());

DROP POLICY IF EXISTS locations_insert_editor ON public.locations;
CREATE POLICY locations_insert_editor ON public.locations
  FOR INSERT TO authenticated WITH CHECK (public.can_edit());

DROP POLICY IF EXISTS locations_update_editor ON public.locations;
CREATE POLICY locations_update_editor ON public.locations
  FOR UPDATE TO authenticated USING (public.can_edit()) WITH CHECK (public.can_edit());

DROP POLICY IF EXISTS locations_delete_admin ON public.locations;
CREATE POLICY locations_delete_admin ON public.locations
  FOR DELETE TO authenticated USING (public.is_admin());

-- Categories
DROP POLICY IF EXISTS categories_select_member ON public.categories;
CREATE POLICY categories_select_member ON public.categories
  FOR SELECT TO authenticated USING (public.is_active_member());

DROP POLICY IF EXISTS categories_insert_editor ON public.categories;
CREATE POLICY categories_insert_editor ON public.categories
  FOR INSERT TO authenticated WITH CHECK (public.can_edit());

DROP POLICY IF EXISTS categories_update_admin ON public.categories;
CREATE POLICY categories_update_admin ON public.categories
  FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS categories_delete_admin ON public.categories;
CREATE POLICY categories_delete_admin ON public.categories
  FOR DELETE TO authenticated USING (public.is_admin());

-- Boxes
DROP POLICY IF EXISTS boxes_select_member ON public.boxes;
CREATE POLICY boxes_select_member ON public.boxes
  FOR SELECT TO authenticated USING (public.is_active_member());

DROP POLICY IF EXISTS boxes_insert_editor ON public.boxes;
CREATE POLICY boxes_insert_editor ON public.boxes
  FOR INSERT TO authenticated WITH CHECK (public.can_edit());

DROP POLICY IF EXISTS boxes_update_editor ON public.boxes;
CREATE POLICY boxes_update_editor ON public.boxes
  FOR UPDATE TO authenticated USING (public.can_edit()) WITH CHECK (public.can_edit());

DROP POLICY IF EXISTS boxes_delete_admin ON public.boxes;
CREATE POLICY boxes_delete_admin ON public.boxes
  FOR DELETE TO authenticated USING (public.is_admin());

-- Items
DROP POLICY IF EXISTS items_select_member ON public.items;
CREATE POLICY items_select_member ON public.items
  FOR SELECT TO authenticated USING (public.is_active_member());

DROP POLICY IF EXISTS items_insert_editor ON public.items;
CREATE POLICY items_insert_editor ON public.items
  FOR INSERT TO authenticated WITH CHECK (public.can_edit());

DROP POLICY IF EXISTS items_update_editor ON public.items;
CREATE POLICY items_update_editor ON public.items
  FOR UPDATE TO authenticated USING (public.can_edit()) WITH CHECK (public.can_edit());

DROP POLICY IF EXISTS items_delete_admin ON public.items;
CREATE POLICY items_delete_admin ON public.items
  FOR DELETE TO authenticated USING (public.is_admin());

-- Sales Data
DROP POLICY IF EXISTS sales_data_select_member ON public.sales_data;
CREATE POLICY sales_data_select_member ON public.sales_data
  FOR SELECT TO authenticated USING (public.is_active_member());

DROP POLICY IF EXISTS sales_data_insert_editor ON public.sales_data;
CREATE POLICY sales_data_insert_editor ON public.sales_data
  FOR INSERT TO authenticated WITH CHECK (public.can_edit());

DROP POLICY IF EXISTS sales_data_update_editor ON public.sales_data;
CREATE POLICY sales_data_update_editor ON public.sales_data
  FOR UPDATE TO authenticated USING (public.can_edit()) WITH CHECK (public.can_edit());

DROP POLICY IF EXISTS sales_data_delete_admin ON public.sales_data;
CREATE POLICY sales_data_delete_admin ON public.sales_data
  FOR DELETE TO authenticated USING (public.is_admin());

-- Item Photos
DROP POLICY IF EXISTS item_photos_select_member ON public.item_photos;
CREATE POLICY item_photos_select_member ON public.item_photos
  FOR SELECT TO authenticated USING (public.is_active_member());

DROP POLICY IF EXISTS item_photos_insert_editor ON public.item_photos;
CREATE POLICY item_photos_insert_editor ON public.item_photos
  FOR INSERT TO authenticated WITH CHECK (public.can_edit());

DROP POLICY IF EXISTS item_photos_update_editor ON public.item_photos;
CREATE POLICY item_photos_update_editor ON public.item_photos
  FOR UPDATE TO authenticated USING (public.can_edit()) WITH CHECK (public.can_edit());

DROP POLICY IF EXISTS item_photos_delete_editor_or_admin ON public.item_photos;
CREATE POLICY item_photos_delete_editor_or_admin ON public.item_photos
  FOR DELETE TO authenticated USING (public.can_edit());

-- =====================================================================
-- 14. ATOMOWE FUNKCJE RPC
-- =====================================================================

-- 14.1 Atomowe przeniesienie przedmiotu między magazynami (bez duplikatów!)
CREATE OR REPLACE FUNCTION public.transfer_item_between_warehouses(
  p_item_id uuid,
  p_target_warehouse_code text,
  p_target_box_id uuid DEFAULT NULL,
  p_target_location_id uuid DEFAULT NULL,
  p_purchase_price numeric DEFAULT NULL,
  p_sale_price numeric DEFAULT NULL,
  p_condition public.item_condition DEFAULT 'used',
  p_sale_status public.sale_status DEFAULT 'available',
  p_sales_notes text DEFAULT NULL
)
RETURNS public.items
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_item public.items;
  v_target_wh_id uuid;
  v_target_box public.boxes;
BEGIN
  IF NOT public.can_edit() THEN
    RAISE EXCEPTION 'Brak uprawnień do przenoszenia przedmiotów.';
  END IF;

  SELECT * INTO v_item FROM public.items WHERE id = p_item_id FOR UPDATE;
  IF v_item.id IS NULL THEN
    RAISE EXCEPTION 'Nie znaleziono przedmiotu.';
  END IF;

  SELECT id INTO v_target_wh_id FROM public.warehouses WHERE code = p_target_warehouse_code;
  IF v_target_wh_id IS NULL THEN
    RAISE EXCEPTION 'Nieprawidłowy docelowy magazyn.';
  END IF;

  IF v_item.warehouse_id = v_target_wh_id THEN
    RAISE EXCEPTION 'Przedmiot znajduje się już w tym magazynie.';
  END IF;

  IF p_target_box_id IS NOT NULL THEN
    SELECT * INTO v_target_box FROM public.boxes WHERE id = p_target_box_id FOR SHARE;
    IF v_target_box.id IS NULL OR v_target_box.warehouse_id <> v_target_wh_id THEN
      RAISE EXCEPTION 'Docelowa paczka nie należy do wybranego magazynu.';
    END IF;
    IF v_target_box.status <> 'open' THEN
      RAISE EXCEPTION 'Docelowa paczka #% nie jest otwarta.', v_target_box.box_number;
    END IF;
  END IF;

  -- Aktualizujemy ten sam rekord (ta sama primary key UUID) — zero duplikatów!
  UPDATE public.items
  SET
    warehouse_id = v_target_wh_id,
    box_id = p_target_box_id,
    location_id = p_target_location_id,
    updated_at = now()
  WHERE id = p_item_id
  RETURNING * INTO v_item;

  IF p_target_warehouse_code = 'sales' THEN
    INSERT INTO public.sales_data (item_id, purchase_price, sale_price, condition, sale_status, sales_notes)
    VALUES (p_item_id, p_purchase_price, p_sale_price, COALESCE(p_condition, 'used'), COALESCE(p_sale_status, 'available'), p_sales_notes)
    ON CONFLICT (item_id) DO UPDATE SET
      purchase_price = COALESCE(EXCLUDED.purchase_price, public.sales_data.purchase_price),
      sale_price = COALESCE(EXCLUDED.sale_price, public.sales_data.sale_price),
      condition = EXCLUDED.condition,
      sale_status = EXCLUDED.sale_status,
      sales_notes = COALESCE(EXCLUDED.sales_notes, public.sales_data.sales_notes),
      updated_at = now();
  END IF;

  RETURN v_item;
END;
$$;

-- 14.2 Przeniesienie przedmiotu między paczkami (lub wypięcie z paczki)
CREATE OR REPLACE FUNCTION public.move_item_to_box(
  p_item_id uuid,
  p_target_box_id uuid DEFAULT NULL,
  p_target_location_id uuid DEFAULT NULL
)
RETURNS public.items
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_item public.items;
BEGIN
  IF NOT public.can_edit() THEN
    RAISE EXCEPTION 'Brak uprawnień do przenoszenia przedmiotów.';
  END IF;

  UPDATE public.items
  SET
    box_id = p_target_box_id,
    location_id = COALESCE(p_target_location_id, location_id),
    updated_at = now()
  WHERE id = p_item_id
  RETURNING * INTO v_item;

  IF v_item.id IS NULL THEN
    RAISE EXCEPTION 'Nie znaleziono przedmiotu.';
  END IF;

  RETURN v_item;
END;
$$;

-- 14.3 Bezpieczna zmiana statusu paczki
CREATE OR REPLACE FUNCTION public.change_box_status(
  p_box_id uuid,
  p_new_status public.box_status
)
RETURNS public.boxes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_box public.boxes;
BEGIN
  IF NOT public.can_edit() THEN
    RAISE EXCEPTION 'Brak uprawnień do zmiany statusu paczki.';
  END IF;

  SELECT * INTO v_box FROM public.boxes WHERE id = p_box_id FOR UPDATE;
  IF v_box.id IS NULL THEN
    RAISE EXCEPTION 'Nie znaleziono paczki.';
  END IF;

  IF v_box.status IN ('full', 'archived') AND p_new_status = 'open' AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Tylko administrator może ponownie otworzyć paczkę pełną lub zarchiwizowaną.';
  END IF;

  UPDATE public.boxes
  SET status = p_new_status, updated_at = now()
  WHERE id = p_box_id
  RETURNING * INTO v_box;

  RETURN v_box;
END;
$$;

-- 14.4 Zaawansowane wyszukiwanie przedmiotów (literówki pg_trgm + unaccent + filtry)
CREATE OR REPLACE FUNCTION public.search_items_advanced(
  p_query text DEFAULT NULL,
  p_warehouse_code text DEFAULT NULL,
  p_category_id uuid DEFAULT NULL,
  p_uncategorized_only boolean DEFAULT false,
  p_box_number integer DEFAULT NULL,
  p_sale_status public.sale_status DEFAULT NULL,
  p_min_price numeric DEFAULT NULL,
  p_max_price numeric DEFAULT NULL,
  p_limit integer DEFAULT 60
)
RETURNS TABLE (
  item_id uuid,
  name text,
  description text,
  quantity integer,
  specs jsonb,
  notes text,
  warehouse_code text,
  warehouse_name text,
  box_id uuid,
  box_number integer,
  box_name text,
  box_status public.box_status,
  category_id uuid,
  category_name text,
  category_color text,
  location_label text,
  location_source text,
  primary_photo_path text,
  purchase_price numeric,
  sale_price numeric,
  condition public.item_condition,
  sale_status public.sale_status,
  relevance real,
  updated_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_q text := public.normalize_pl_text(COALESCE(p_query, ''));
BEGIN
  IF NOT public.is_active_member() THEN
    RAISE EXCEPTION 'Brak dostępu.';
  END IF;

  RETURN QUERY
  SELECT
    i.id AS item_id,
    i.name,
    i.description,
    i.quantity,
    i.specs,
    i.notes,
    w.code AS warehouse_code,
    w.name AS warehouse_name,
    b.id AS box_id,
    b.box_number,
    b.name AS box_name,
    b.status AS box_status,
    c.id AS category_id,
    c.name AS category_name,
    c.color AS category_color,
    NULLIF(
      concat_ws(' • ',
        NULLIF(trim(COALESCE(li.custom_label, lb.custom_label, '')), ''),
        CASE WHEN COALESCE(li.room, lb.room) IS NOT NULL THEN 'Pom: ' || COALESCE(li.room, lb.room) END,
        CASE WHEN COALESCE(li.rack, lb.rack) IS NOT NULL THEN 'Regał ' || COALESCE(li.rack, lb.rack) END,
        CASE WHEN COALESCE(li.shelf, lb.shelf) IS NOT NULL THEN 'Półka ' || COALESCE(li.shelf, lb.shelf) END,
        COALESCE(li.position, lb.position)
      ),
      ''
    ) AS location_label,
    CASE
      WHEN li.id IS NOT NULL THEN 'item'
      WHEN lb.id IS NOT NULL THEN 'box'
      ELSE NULL
    END AS location_source,
    (
      SELECT p.storage_path
      FROM public.item_photos p
      WHERE p.item_id = i.id
      ORDER BY p.is_primary DESC, p.sort_order ASC, p.created_at ASC
      LIMIT 1
    ) AS primary_photo_path,
    sd.purchase_price,
    sd.sale_price,
    sd.condition,
    sd.sale_status,
    CASE
      WHEN v_q = '' THEN 1.0::real
      ELSE (
        (CASE WHEN i.name_normalized = v_q THEN 3.0 ELSE 0.0 END) +
        (CASE WHEN i.name_normalized LIKE v_q || '%' THEN 2.0 ELSE 0.0 END) +
        (CASE WHEN i.name_normalized LIKE '%' || v_q || '%' THEN 1.2 ELSE 0.0 END) +
        (CASE WHEN i.search_text_normalized LIKE '%' || v_q || '%' THEN 0.5 ELSE 0.0 END) +
        extensions.similarity(i.name_normalized, v_q) * 2.0 +
        extensions.similarity(i.search_text_normalized, v_q) * 0.6 +
        (CASE WHEN b.box_number::text = v_q THEN 2.5 ELSE 0.0 END)
      )::real
    END AS relevance,
    i.updated_at
  FROM public.items i
  JOIN public.warehouses w ON w.id = i.warehouse_id
  LEFT JOIN public.boxes b ON b.id = i.box_id
  LEFT JOIN public.categories c ON c.id = i.category_id
  LEFT JOIN public.locations li ON li.id = i.location_id
  LEFT JOIN public.locations lb ON lb.id = b.location_id
  LEFT JOIN public.sales_data sd ON sd.item_id = i.id
  WHERE
    (p_warehouse_code IS NULL OR p_warehouse_code = 'all' OR w.code = p_warehouse_code)
    AND (
      CASE
        WHEN p_uncategorized_only THEN i.category_id IS NULL
        WHEN p_category_id IS NOT NULL THEN i.category_id = p_category_id
        ELSE true
      END
    )
    AND (p_box_number IS NULL OR b.box_number = p_box_number)
    AND (p_sale_status IS NULL OR sd.sale_status = p_sale_status)
    AND (p_min_price IS NULL OR sd.sale_price >= p_min_price)
    AND (p_max_price IS NULL OR sd.sale_price <= p_max_price)
    AND (
      v_q = ''
      OR i.name_normalized LIKE '%' || v_q || '%'
      OR i.search_text_normalized LIKE '%' || v_q || '%'
      OR extensions.similarity(i.name_normalized, v_q) >= 0.22
      OR extensions.word_similarity(v_q, i.name_normalized) >= 0.45
      OR (b.box_number::text = v_q)
      OR (b.name_normalized LIKE '%' || v_q || '%')
    )
  ORDER BY relevance DESC, i.updated_at DESC
  LIMIT GREATEST(1, LEAST(p_limit, 200));
END;
$$;

-- 14.5 Inteligentne sugerowanie paczek na podstawie podobnych przedmiotów w bazie
CREATE OR REPLACE FUNCTION public.suggest_similar_boxes(
  p_item_name text,
  p_description text DEFAULT NULL,
  p_warehouse_code text DEFAULT 'general',
  p_category_id uuid DEFAULT NULL,
  p_limit integer DEFAULT 5
)
RETURNS TABLE (
  box_id uuid,
  box_number integer,
  box_name text,
  box_status public.box_status,
  warehouse_code text,
  score real,
  matched_items text[],
  reason text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_norm text := public.normalize_pl_text(COALESCE(p_item_name, ''));
  v_full text := public.normalize_pl_text(COALESCE(p_item_name, '') || ' ' || COALESCE(p_description, ''));
  v_first_token text;
BEGIN
  IF NOT public.is_active_member() OR length(v_norm) < 2 THEN
    RETURN;
  END IF;

  -- Pierwsze znaczące słowo (np. "przedluzacz" z "przedluzacz 1,5 m")
  v_first_token := split_part(regexp_replace(v_norm, '[0-9,./-]+', ' ', 'g'), ' ', 1);

  RETURN QUERY
  WITH scored_items AS (
    SELECT
      i.box_id,
      i.name AS item_name,
      (
        extensions.similarity(i.name_normalized, v_norm) * 2.2 +
        (CASE WHEN length(v_first_token) >= 3 AND i.name_normalized LIKE '%' || v_first_token || '%' THEN 1.8 ELSE 0.0 END) +
        (CASE WHEN p_category_id IS NOT NULL AND i.category_id = p_category_id THEN 0.55 ELSE 0.0 END) +
        extensions.word_similarity(v_norm, i.search_text_normalized) * 0.6
      )::real AS item_score
    FROM public.items i
    JOIN public.warehouses w ON w.id = i.warehouse_id
    WHERE i.box_id IS NOT NULL
      AND w.code = p_warehouse_code
      AND (
        extensions.similarity(i.name_normalized, v_norm) >= 0.25
        OR (length(v_first_token) >= 3 AND i.name_normalized LIKE '%' || v_first_token || '%')
        OR (p_category_id IS NOT NULL AND i.category_id = p_category_id)
        OR extensions.word_similarity(v_first_token, i.name_normalized) >= 0.55
      )
  )
  SELECT
    b.id AS box_id,
    b.box_number,
    b.name AS box_name,
    b.status AS box_status,
    w.code AS warehouse_code,
    (MAX(si.item_score) + LEAST(COUNT(*) * 0.15, 0.75))::real AS score,
    (array_agg(DISTINCT si.item_name))[1:4] AS matched_items,
    CASE
      WHEN MAX(si.item_score) >= 1.8 THEN 'W tej paczce są już bardzo podobne przedmioty'
      WHEN p_category_id IS NOT NULL THEN 'Ta paczka zawiera podobne przedmioty z tej samej kategorii'
      ELSE 'W tej paczce znaleziono powiązane przedmioty'
    END AS reason
  FROM scored_items si
  JOIN public.boxes b ON b.id = si.box_id
  JOIN public.warehouses w ON w.id = b.warehouse_id
  WHERE b.status <> 'archived'
  GROUP BY b.id, b.box_number, b.name, b.status, w.code
  HAVING MAX(si.item_score) >= 0.55
  ORDER BY
    CASE WHEN b.status = 'open' THEN 0 ELSE 1 END,
    score DESC
  LIMIT GREATEST(1, LEAST(p_limit, 10));
END;
$$;

-- 14.6 Wyszukiwanie po zdjęciu — wektorowe AI (pgvector cosine)
CREATE OR REPLACE FUNCTION public.match_items_by_image(
  p_query_embedding extensions.vector(512),
  p_warehouse_code text DEFAULT 'all',
  p_category_id uuid DEFAULT NULL,
  p_box_number integer DEFAULT NULL,
  p_limit integer DEFAULT 12
)
RETURNS TABLE (
  item_id uuid,
  name text,
  quantity integer,
  warehouse_code text,
  warehouse_name text,
  box_number integer,
  box_name text,
  location_label text,
  matched_photo_path text,
  similarity double precision
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF NOT public.is_active_member() THEN
    RAISE EXCEPTION 'Brak dostępu.';
  END IF;

  RETURN QUERY
  WITH ranked AS (
    SELECT
      p.item_id,
      p.storage_path,
      (1 - (p.embedding <=> p_query_embedding))::double precision AS sim,
      ROW_NUMBER() OVER (PARTITION BY p.item_id ORDER BY (p.embedding <=> p_query_embedding) ASC) AS rn
    FROM public.item_photos p
    JOIN public.items i ON i.id = p.item_id
    JOIN public.warehouses w ON w.id = i.warehouse_id
    LEFT JOIN public.boxes b ON b.id = i.box_id
    WHERE p.embedding IS NOT NULL
      AND (p_warehouse_code IS NULL OR p_warehouse_code = 'all' OR w.code = p_warehouse_code)
      AND (p_category_id IS NULL OR i.category_id = p_category_id)
      AND (p_box_number IS NULL OR b.box_number = p_box_number)
  )
  SELECT
    i.id AS item_id,
    i.name,
    i.quantity,
    w.code AS warehouse_code,
    w.name AS warehouse_name,
    b.box_number,
    b.name AS box_name,
    NULLIF(
      concat_ws(' • ',
        NULLIF(trim(COALESCE(li.custom_label, lb.custom_label, '')), ''),
        CASE WHEN COALESCE(li.room, lb.room) IS NOT NULL THEN 'Pom: ' || COALESCE(li.room, lb.room) END,
        CASE WHEN COALESCE(li.rack, lb.rack) IS NOT NULL THEN 'Regał ' || COALESCE(li.rack, lb.rack) END,
        CASE WHEN COALESCE(li.shelf, lb.shelf) IS NOT NULL THEN 'Półka ' || COALESCE(li.shelf, lb.shelf) END
      ),
      ''
    ) AS location_label,
    r.storage_path AS matched_photo_path,
    r.sim AS similarity
  FROM ranked r
  JOIN public.items i ON i.id = r.item_id
  JOIN public.warehouses w ON w.id = i.warehouse_id
  LEFT JOIN public.boxes b ON b.id = i.box_id
  LEFT JOIN public.locations li ON li.id = i.location_id
  LEFT JOIN public.locations lb ON lb.id = b.location_id
  WHERE r.rn = 1
  ORDER BY r.sim DESC
  LIMIT GREATEST(1, LEAST(p_limit, 30));
END;
$$;

-- 14.7 Drugorzędne wyszukiwanie po lokalnym deskryptorze wizualnym (kolor + luminancja + krawędzie)
CREATE OR REPLACE FUNCTION public.match_items_by_fingerprint(
  p_fingerprint real[],
  p_warehouse_code text DEFAULT 'all',
  p_category_id uuid DEFAULT NULL,
  p_box_number integer DEFAULT NULL,
  p_limit integer DEFAULT 12
)
RETURNS TABLE (
  item_id uuid,
  name text,
  quantity integer,
  warehouse_code text,
  warehouse_name text,
  box_number integer,
  box_name text,
  location_label text,
  matched_photo_path text,
  similarity double precision
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
BEGIN
  IF NOT public.is_active_member() THEN
    RAISE EXCEPTION 'Brak dostępu.';
  END IF;

  RETURN QUERY
  WITH ranked AS (
    SELECT
      p.item_id,
      p.storage_path,
      public.cosine_similarity_real(p.visual_fingerprint, p_fingerprint) AS sim,
      ROW_NUMBER() OVER (
        PARTITION BY p.item_id
        ORDER BY public.cosine_similarity_real(p.visual_fingerprint, p_fingerprint) DESC
      ) AS rn
    FROM public.item_photos p
    JOIN public.items i ON i.id = p.item_id
    JOIN public.warehouses w ON w.id = i.warehouse_id
    LEFT JOIN public.boxes b ON b.id = i.box_id
    WHERE p.visual_fingerprint IS NOT NULL
      AND (p_warehouse_code IS NULL OR p_warehouse_code = 'all' OR w.code = p_warehouse_code)
      AND (p_category_id IS NULL OR i.category_id = p_category_id)
      AND (p_box_number IS NULL OR b.box_number = p_box_number)
  )
  SELECT
    i.id AS item_id,
    i.name,
    i.quantity,
    w.code AS warehouse_code,
    w.name AS warehouse_name,
    b.box_number,
    b.name AS box_name,
    NULLIF(
      concat_ws(' • ',
        NULLIF(trim(COALESCE(li.custom_label, lb.custom_label, '')), ''),
        CASE WHEN COALESCE(li.room, lb.room) IS NOT NULL THEN 'Pom: ' || COALESCE(li.room, lb.room) END,
        CASE WHEN COALESCE(li.rack, lb.rack) IS NOT NULL THEN 'Regał ' || COALESCE(li.rack, lb.rack) END,
        CASE WHEN COALESCE(li.shelf, lb.shelf) IS NOT NULL THEN 'Półka ' || COALESCE(li.shelf, lb.shelf) END
      ),
      ''
    ) AS location_label,
    r.storage_path AS matched_photo_path,
    r.sim AS similarity
  FROM ranked r
  JOIN public.items i ON i.id = r.item_id
  JOIN public.warehouses w ON w.id = i.warehouse_id
  LEFT JOIN public.boxes b ON b.id = i.box_id
  LEFT JOIN public.locations li ON li.id = i.location_id
  LEFT JOIN public.locations lb ON lb.id = b.location_id
  WHERE r.rn = 1
  ORDER BY r.sim DESC
  LIMIT GREATEST(1, LEAST(p_limit, 30));
END;
$$;

-- 14.8 Podsumowanie magazynu sprzedażowego
CREATE OR REPLACE FUNCTION public.get_sales_summary()
RETURNS TABLE (
  available_items bigint,
  reserved_items bigint,
  sold_items bigint,
  available_units bigint,
  reserved_units bigint,
  sold_units bigint,
  total_active_sale_value numeric,
  total_sold_value numeric
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    COUNT(*) FILTER (WHERE COALESCE(sd.sale_status, 'available') = 'available'),
    COUNT(*) FILTER (WHERE sd.sale_status = 'reserved'),
    COUNT(*) FILTER (WHERE sd.sale_status = 'sold'),
    COALESCE(SUM(i.quantity) FILTER (WHERE COALESCE(sd.sale_status, 'available') = 'available'), 0),
    COALESCE(SUM(i.quantity) FILTER (WHERE sd.sale_status = 'reserved'), 0),
    COALESCE(SUM(i.quantity) FILTER (WHERE sd.sale_status = 'sold'), 0),
    COALESCE(SUM(COALESCE(sd.sale_price, 0) * i.quantity) FILTER (WHERE COALESCE(sd.sale_status, 'available') IN ('available', 'reserved')), 0),
    COALESCE(SUM(COALESCE(sd.sale_price, 0) * i.quantity) FILTER (WHERE sd.sale_status = 'sold'), 0)
  FROM public.items i
  JOIN public.warehouses w ON w.id = i.warehouse_id AND w.code = 'sales'
  LEFT JOIN public.sales_data sd ON sd.item_id = i.id
  WHERE public.is_active_member();
$$;

-- 14.9 Statystyki na dashboard
CREATE OR REPLACE FUNCTION public.get_dashboard_stats()
RETURNS TABLE (
  general_boxes_count bigint,
  sales_boxes_count bigint,
  general_items_count bigint,
  sales_items_count bigint,
  general_units_count bigint,
  sales_units_count bigint,
  uncategorized_count bigint,
  photos_ready_ai bigint,
  photos_total bigint
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    (SELECT COUNT(*) FROM public.boxes b JOIN public.warehouses w ON w.id = b.warehouse_id WHERE w.code = 'general' AND b.status <> 'archived'),
    (SELECT COUNT(*) FROM public.boxes b JOIN public.warehouses w ON w.id = b.warehouse_id WHERE w.code = 'sales' AND b.status <> 'archived'),
    (SELECT COUNT(*) FROM public.items i JOIN public.warehouses w ON w.id = i.warehouse_id WHERE w.code = 'general'),
    (SELECT COUNT(*) FROM public.items i JOIN public.warehouses w ON w.id = i.warehouse_id WHERE w.code = 'sales'),
    (SELECT COALESCE(SUM(i.quantity), 0) FROM public.items i JOIN public.warehouses w ON w.id = i.warehouse_id WHERE w.code = 'general'),
    (SELECT COALESCE(SUM(i.quantity), 0) FROM public.items i JOIN public.warehouses w ON w.id = i.warehouse_id WHERE w.code = 'sales'),
    (SELECT COUNT(*) FROM public.items i WHERE i.category_id IS NULL),
    (SELECT COUNT(*) FROM public.item_photos p WHERE p.embedding IS NOT NULL),
    (SELECT COUNT(*) FROM public.item_photos p)
  WHERE public.is_active_member();
$$;

-- Uprawnienia EXECUTE dla zalogowanych
GRANT EXECUTE ON FUNCTION public.get_my_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_active_member() TO authenticated;
GRANT EXECUTE ON FUNCTION public.can_edit() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.transfer_item_between_warehouses(uuid, text, uuid, uuid, numeric, numeric, public.item_condition, public.sale_status, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.move_item_to_box(uuid, uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.change_box_status(uuid, public.box_status) TO authenticated;
GRANT EXECUTE ON FUNCTION public.search_items_advanced(text, text, uuid, boolean, integer, public.sale_status, numeric, numeric, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.suggest_similar_boxes(text, text, text, uuid, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.match_items_by_image(extensions.vector, text, uuid, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.match_items_by_fingerprint(real[], text, uuid, integer, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_sales_summary() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_dashboard_stats() TO authenticated;
