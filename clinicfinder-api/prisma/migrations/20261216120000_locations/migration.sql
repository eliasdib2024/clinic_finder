-- DropIndex
DROP INDEX "clinics_clinic_name_key";

-- AlterTable
ALTER TABLE "cities" ADD COLUMN     "city_latitude" DOUBLE PRECISION,
ADD COLUMN     "city_longitude" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "clinics" ADD COLUMN     "clinic_imported_at" TIMESTAMPTZ(3),
ADD COLUMN     "clinic_latitude" DOUBLE PRECISION,
ADD COLUMN     "clinic_longitude" DOUBLE PRECISION,
ADD COLUMN     "clinic_opening_hours" VARCHAR(255),
ADD COLUMN     "clinic_osm_id" VARCHAR(30),
ADD COLUMN     "clinic_website" VARCHAR(255);

-- AlterTable
ALTER TABLE "doctors" ADD COLUMN     "practice_latitude" DOUBLE PRECISION,
ADD COLUMN     "practice_longitude" DOUBLE PRECISION;

-- CreateIndex
CREATE UNIQUE INDEX "clinics_clinic_osm_id_key" ON "clinics"("clinic_osm_id");

-- CreateIndex
CREATE INDEX "clinics_clinic_latitude_clinic_longitude_idx" ON "clinics"("clinic_latitude", "clinic_longitude");


-- Coordinates: both or neither, and inside a sane range (Lebanon is ~33.0–34.7 N, 35.1–36.7 E;
-- the API checks the Lebanese bounds, the database only rejects impossible values)
ALTER TABLE "cities"  ADD CONSTRAINT "cities_coordinates_chk"  CHECK ((city_latitude IS NULL) = (city_longitude IS NULL) AND (city_latitude IS NULL OR (city_latitude BETWEEN -90 AND 90 AND city_longitude BETWEEN -180 AND 180)));
ALTER TABLE "clinics" ADD CONSTRAINT "clinics_coordinates_chk" CHECK ((clinic_latitude IS NULL) = (clinic_longitude IS NULL) AND (clinic_latitude IS NULL OR (clinic_latitude BETWEEN -90 AND 90 AND clinic_longitude BETWEEN -180 AND 180)));
ALTER TABLE "doctors" ADD CONSTRAINT "doctors_coordinates_chk" CHECK ((practice_latitude IS NULL) = (practice_longitude IS NULL) AND (practice_latitude IS NULL OR (practice_latitude BETWEEN -90 AND 90 AND practice_longitude BETWEEN -180 AND 180)));

-- The 15 clinics seeded before this migration were invented names. Remove them, unless a doctor already chose one
-- (that doctor keeps it until they pick a real clinic). Real clinics are imported with: npm run clinics:import
DELETE FROM "clinics" c
WHERE c.clinic_osm_id IS NULL
  AND c.clinic_name IN (
    'Cedar Heights Medical Center', 'Hamra Polyclinic', 'Verdun Specialists Clinic', 'Baabda Valley Hospital',
    'Metn Family Health Center', 'Jounieh Bay Medical Center', 'Byblos Coast Clinic', 'Al Mina Polyclinic',
    'Batroun Seaside Clinic', 'Halba Community Health Center', 'Old Port Medical Center', 'Citrus Grove Hospital',
    'Nabatieh Hills Clinic', 'Vineyard Medical Center', 'Temple Road Polyclinic')
  AND NOT EXISTS (SELECT 1 FROM "doctors" d WHERE d.clinic_id = c.clinic_id);
