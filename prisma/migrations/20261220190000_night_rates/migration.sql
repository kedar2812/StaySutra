-- AlterTable
ALTER TABLE "Property" ADD COLUMN     "extraGuestFee" INTEGER,
ADD COLUMN     "securityDeposit" INTEGER,
ADD COLUMN     "sundayPrice" INTEGER,
ADD COLUMN     "weekendPrice" INTEGER;

-- Kashele Farmhouse: the client's own rates and guest limit, 20 December 2026.
-- startingPrice becomes the Monday to Thursday rate. Only touches the record
-- while it still carries the old imported price.
UPDATE "Property" SET
  "startingPrice" = 24999,
  "sundayPrice" = 29999,
  "weekendPrice" = 34999,
  "priceLabel" = NULL,
  "priceGroupSize" = 10,
  "extraGuestFee" = 3500,
  "securityDeposit" = 5000,
  "priceNote" = 'For the whole farmhouse, for up to 10 guests.',
  "maxGuests" = 15,
  "description" = replace("description", 'The base price covers six guests, with a charge for each extra guest up to the maximum.', 'The price covers 10 guests, with a charge for each extra guest, up to 15 staying overnight.'),
  "houseRules" = array_replace("houseRules", 'Up to 20 guests; the base price covers 6.', 'Up to 15 overnight guests; the price covers 10.'),
  "updatedAt" = now()
WHERE "slug" = 'kashele-farmhouse-karjat' AND "startingPrice" = 34999 AND "weekendPrice" IS NULL;
