-- =====================================================================
-- OPCJONALNE DANE PRZYKŁADOWE (uruchom tylko jeśli chcesz przetestować
-- działanie sugestii paczek, wyszukiwarki i podsumowania sprzedażowego!)
-- =====================================================================

DO $$
DECLARE
  v_gen uuid;
  v_sales uuid;
  v_cat_cables uuid;
  v_cat_tools uuid;
  v_cat_light uuid;
  v_cat_parts uuid;
  v_cat_elec uuid;
  v_loc_a uuid;
  v_loc_b uuid;
  v_box_1001 uuid;
  v_box_1002 uuid;
  v_box_1003 uuid;
  v_item_s1 uuid;
  v_item_s2 uuid;
BEGIN
  SELECT id INTO v_gen FROM public.warehouses WHERE code = 'general';
  SELECT id INTO v_sales FROM public.warehouses WHERE code = 'sales';
  SELECT id INTO v_cat_cables FROM public.categories WHERE slug = 'kable-i-przewody';
  SELECT id INTO v_cat_tools FROM public.categories WHERE slug = 'elektronarzedzia';
  SELECT id INTO v_cat_light FROM public.categories WHERE slug = 'oswietlenie';
  SELECT id INTO v_cat_parts FROM public.categories WHERE slug = 'czesci-i-materialy';
  SELECT id INTO v_cat_elec FROM public.categories WHERE slug = 'elektronika';

  INSERT INTO public.locations (warehouse_id, room, rack, shelf, position, custom_label)
  VALUES (v_gen, 'Magazyn A', '3', '2', 'Lewa strona', 'Regał kabli')
  RETURNING id INTO v_loc_a;

  INSERT INTO public.locations (warehouse_id, room, rack, shelf, custom_label)
  VALUES (v_sales, 'Pokój sprzedaży', '1', '1', 'Półka wystawowa')
  RETURNING id INTO v_loc_b;

  INSERT INTO public.boxes (warehouse_id, name, description, status, location_id, max_items)
  VALUES (v_gen, 'Kable i przedłużacze krótkie', 'Przedłużacze do 5 m i przewody HDMI', 'open', v_loc_a, 20)
  RETURNING id INTO v_box_1001;

  INSERT INTO public.boxes (warehouse_id, name, description, status, location_id, width_cm, height_cm, depth_cm)
  VALUES (v_gen, 'Kable długie i zewnętrzne', 'Przedłużacze bębnowe i 10 m+', 'open', v_loc_a, 60, 40, 40)
  RETURNING id INTO v_box_1002;

  INSERT INTO public.boxes (warehouse_id, name, description, status, location_id)
  VALUES (v_sales, 'Elektronika do wystawienia', 'Sprawdzone akcesoria gotowe do wysyłki', 'open', v_loc_b)
  RETURNING id INTO v_box_1003;

  INSERT INTO public.items (warehouse_id, box_id, category_id, name, description, quantity, specs)
  VALUES
    (v_gen, v_box_1001, v_cat_cables, 'Przedłużacz 3 m', 'Biały przedłużacz 3 gniazda z uziemieniem', 2, '{"Długość":"3 m","Gniazda":"3","Kolor":"biały"}'::jsonb),
    (v_gen, v_box_1001, v_cat_cables, 'Przedłużacz 5 m', 'Czarny przedłużacz 5 gniazd z wyłącznikiem', 1, '{"Długość":"5 m","Gniazda":"5","Kolor":"czarny"}'::jsonb),
    (v_gen, v_box_1002, v_cat_cables, 'Przedłużacz 10 m', 'Pomarańczowy przedłużacz ogrodowy', 1, '{"Długość":"10 m","IP":"IP44"}'::jsonb),
    (v_gen, v_box_1001, v_cat_cables, 'Kabel HDMI 2 m', 'HDMI 2.0 w oplocie', 3, '{"Długość":"2 m","Standard":"HDMI 2.0"}'::jsonb),
    (v_gen, v_box_1001, v_cat_cables, 'Kabel HDMI 5 m', 'Długi kabel HDMI 4K', 1, '{"Długość":"5 m","Standard":"4K 60Hz"}'::jsonb),
    (v_gen, NULL, v_cat_tools, 'Wiertarka Bosch GSB 13', 'Wiertarka udarowa w walizce', 1, '{"Moc":"600 W","Producent":"Bosch"}'::jsonb),
    (v_gen, NULL, v_cat_parts, 'Zestaw śrub M6', 'Stal nierdzewna z nakrętkami', 1, '{"Rozmiar":"M6","Liczba szt.":"120"}'::jsonb),
    (v_gen, NULL, v_cat_light, 'Lampka LED biurkowa', 'Składana lampka USB 3 barwy światła', 2, '{"Zasilanie":"USB-C","Moc":"8 W"}'::jsonb);

  INSERT INTO public.items (warehouse_id, box_id, category_id, name, description, quantity, specs)
  VALUES (v_sales, v_box_1003, v_cat_elec, 'Router Wi-Fi 6 AX1800', 'Sprawny, komplet z zasilaczem', 2, '{"Standard":"Wi-Fi 6","Stan":"testowany"}'::jsonb)
  RETURNING id INTO v_item_s1;

  INSERT INTO public.sales_data (item_id, purchase_price, sale_price, condition, sale_status, sales_notes)
  VALUES (v_item_s1, 95.00, 189.00, 'like_new', 'available', 'Oryginalne pudełko');

  INSERT INTO public.items (warehouse_id, box_id, category_id, name, description, quantity, specs)
  VALUES (v_sales, v_box_1003, v_cat_light, 'Lampka biurkowa LED USB', 'Nowa z nadwyżki magazynowej', 1, '{"Barwa":"3000K-6000K"}'::jsonb)
  RETURNING id INTO v_item_s2;

  INSERT INTO public.sales_data (item_id, purchase_price, sale_price, condition, sale_status, sales_notes)
  VALUES (v_item_s2, 35.00, 79.00, 'new', 'reserved', 'Zarezerwowana do piątku');
END $$;
