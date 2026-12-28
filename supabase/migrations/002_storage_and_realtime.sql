-- =====================================================================
-- MagazynDuo — Migracja 002: Prywatny bucket na zdjęcia + Realtime
-- =====================================================================

-- 1. Prywatny bucket (zdjęcia NIGDY nie są dostępne publicznie bez logowania!)
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'warehouse-photos',
  'warehouse-photos',
  false,
  10485760, -- 10 MB na plik
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
)
ON CONFLICT (id) DO UPDATE SET
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];

-- 2. Polityki RLS dla storage.objects
DROP POLICY IF EXISTS warehouse_photos_read ON storage.objects;
CREATE POLICY warehouse_photos_read ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'warehouse-photos' AND public.is_active_member());

DROP POLICY IF EXISTS warehouse_photos_insert ON storage.objects;
CREATE POLICY warehouse_photos_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'warehouse-photos' AND public.can_edit());

DROP POLICY IF EXISTS warehouse_photos_update ON storage.objects;
CREATE POLICY warehouse_photos_update ON storage.objects
  FOR UPDATE TO authenticated
  USING (bucket_id = 'warehouse-photos' AND public.can_edit())
  WITH CHECK (bucket_id = 'warehouse-photos' AND public.can_edit());

DROP POLICY IF EXISTS warehouse_photos_delete ON storage.objects;
CREATE POLICY warehouse_photos_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'warehouse-photos' AND public.can_edit());

-- 3. Synchronizacja w czasie rzeczywistym (Supabase Realtime)
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['boxes', 'items', 'sales_data', 'item_photos', 'locations', 'categories', 'profiles'] LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    EXCEPTION WHEN duplicate_object THEN
      NULL;
    END;
  END LOOP;
END $$;
