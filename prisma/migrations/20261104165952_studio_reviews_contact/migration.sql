-- CreateEnum
CREATE TYPE "ReviewSource" AS ENUM ('STAYSUTRA', 'AIRBNB', 'GOOGLE', 'BOOKING_COM', 'WHATSAPP', 'OTHER');

-- AlterTable
ALTER TABLE "CalendarFeed" ADD COLUMN     "lastOkAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Review" ADD COLUMN     "city" TEXT,
ADD COLUMN     "enquiryId" TEXT,
ADD COLUMN     "isFeatured" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "isVerified" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "rejectedAt" TIMESTAMP(3),
ADD COLUMN     "repliedAt" TIMESTAMP(3),
ADD COLUMN     "reply" TEXT,
ADD COLUMN     "source" "ReviewSource" NOT NULL DEFAULT 'STAYSUTRA',
ADD COLUMN     "stayedOn" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "ReviewInvite" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "enquiryId" TEXT,
    "guestName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "reviewId" TEXT,

    CONSTRAINT "ReviewInvite_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudioPhoto" (
    "id" TEXT NOT NULL,
    "mediaId" TEXT NOT NULL,
    "title" TEXT,
    "caption" TEXT,
    "location" TEXT,
    "series" TEXT,
    "takenOn" TIMESTAMP(3),
    "isPublished" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudioPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ReviewInvite_tokenHash_key" ON "ReviewInvite"("tokenHash");

-- CreateIndex
CREATE INDEX "ReviewInvite_enquiryId_idx" ON "ReviewInvite"("enquiryId");

-- CreateIndex
CREATE INDEX "StudioPhoto_isPublished_sortOrder_idx" ON "StudioPhoto"("isPublished", "sortOrder");

-- CreateIndex
CREATE INDEX "Review_isPublished_isFeatured_idx" ON "Review"("isPublished", "isFeatured");

-- AddForeignKey
ALTER TABLE "StudioPhoto" ADD CONSTRAINT "StudioPhoto_mediaId_fkey" FOREIGN KEY ("mediaId") REFERENCES "Media"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ─── Data ────────────────────────────────────────────────────────────────

-- A feed whose last sync succeeded has, by definition, a last good sync.
UPDATE "CalendarFeed" SET "lastOkAt" = "lastSyncedAt" WHERE "lastStatus" = 'OK';

-- The business's official contact details and location (November 2026).
-- Rows only exist where the team saved them from the dashboard; everywhere
-- else the defaults in content/site.json already carry the new values.
UPDATE "SiteSetting" SET "value" = '"+91 77150 73653"'::jsonb WHERE "key" = 'phone';
UPDATE "SiteSetting" SET "value" = '"917715073653"'::jsonb WHERE "key" = 'whatsappNumber';
UPDATE "SiteSetting" SET "value" = '"staysutrain@gmail.com"'::jsonb WHERE "key" = 'email';
UPDATE "SiteSetting" SET "value" = '"Mumbai, India"'::jsonb WHERE "key" = 'officeLocality';

-- The homepage hero's last line, if the hero copy was edited and saved.
UPDATE "SiteSection"
SET "fields" = jsonb_set("fields", '{lede}', to_jsonb(replace("fields"->>'lede', 'Everyone who travels properly is welcome.', 'Everyone who has a story to tell is welcome.')))
WHERE "key" = 'home.hero' AND "fields"->>'lede' LIKE '%travels properly%';
