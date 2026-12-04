-- CreateEnum
CREATE TYPE "GeoPrecision" AS ENUM ('ADDRESS', 'CITY');

-- AlterTable
ALTER TABLE "establishments" ADD COLUMN     "geoPrecision" "GeoPrecision",
ADD COLUMN     "latitude" DOUBLE PRECISION,
ADD COLUMN     "longitude" DOUBLE PRECISION;
