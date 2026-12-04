-- Preise vereinfacht: je Fall genau ein Feld.
--   Verpflegung „immer dabei“  → ein Preis inkl. Verpflegung (price_night bzw. prices.night / prices.dayGuest)
--   Verpflegung „wählbar“       → Preis ohne (price_night, night, dayGuest) und mit Verpflegung (price_night_meals, nightMeals, dayGuestMeals)
-- Den Aufschlag „Verpflegung pro Tag“ (prices.mealsDay) gibt es nicht mehr. Die Umrechnung ergibt dieselben Beträge wie vorher:
-- früher „mit Essen“ leer = Nachtpreis + Verpflegung pro Tag, Tagesgast mit Essen = Tagesgast + Verpflegung pro Tag.

-- Zimmerarten zuerst (brauchen noch mealsDay aus den Einstellungen)
UPDATE lodging_types SET price_night = CASE WHEN price_night_meals > 0 THEN price_night_meals
    ELSE price_night + COALESCE((SELECT json_extract(r.data, '$.prices.mealsDay') FROM reg_settings r WHERE r.con_id = lodging_types.con_id), 0) END
  WHERE EXISTS (SELECT 1 FROM reg_settings r WHERE r.con_id = lodging_types.con_id
    AND json_extract(r.data, '$.meals.offered') = 1 AND COALESCE(json_extract(r.data, '$.meals.overnight'), 'included') = 'included');

UPDATE lodging_types SET price_night_meals = price_night + COALESCE((SELECT json_extract(r.data, '$.prices.mealsDay') FROM reg_settings r WHERE r.con_id = lodging_types.con_id), 0)
  WHERE price_night_meals = 0 AND EXISTS (SELECT 1 FROM reg_settings r WHERE r.con_id = lodging_types.con_id
    AND json_extract(r.data, '$.meals.offered') = 1 AND json_extract(r.data, '$.meals.overnight') = 'optional');

-- Einstellungen (alle Ausdrücke lesen noch die alten Werte)
UPDATE reg_settings SET data = json_set(data,
  '$.prices.night', CASE WHEN json_extract(data, '$.meals.offered') = 1 AND COALESCE(json_extract(data, '$.meals.overnight'), 'included') = 'included'
      THEN COALESCE(NULLIF(json_extract(data, '$.prices.nightMeals'), 0), COALESCE(json_extract(data, '$.prices.night'), 0) + COALESCE(json_extract(data, '$.prices.mealsDay'), 0))
      ELSE COALESCE(json_extract(data, '$.prices.night'), 0) END,
  '$.prices.nightMeals', CASE WHEN json_extract(data, '$.meals.offered') = 1 AND json_extract(data, '$.meals.overnight') = 'optional'
      THEN COALESCE(NULLIF(json_extract(data, '$.prices.nightMeals'), 0), COALESCE(json_extract(data, '$.prices.night'), 0) + COALESCE(json_extract(data, '$.prices.mealsDay'), 0))
      ELSE COALESCE(json_extract(data, '$.prices.nightMeals'), 0) END,
  '$.prices.dayGuest', CASE WHEN json_extract(data, '$.meals.offered') = 1 AND json_extract(data, '$.meals.dayGuests') = 'required'
      THEN COALESCE(json_extract(data, '$.prices.dayGuest'), 0) + COALESCE(json_extract(data, '$.prices.mealsDay'), 0)
      ELSE COALESCE(json_extract(data, '$.prices.dayGuest'), 0) END,
  '$.prices.dayGuestMeals', COALESCE(json_extract(data, '$.prices.dayGuest'), 0) + COALESCE(json_extract(data, '$.prices.mealsDay'), 0))
WHERE json_extract(data, '$.prices.dayGuestMeals') IS NULL;

UPDATE reg_settings SET data = json_remove(data, '$.prices.mealsDay') WHERE json_extract(data, '$.prices.mealsDay') IS NOT NULL;
