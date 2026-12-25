-- Record what each person actually paid, so refunds never depend on the current price.
ALTER TABLE "date_reservations" ADD COLUMN     "userAPaidKobo" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "userBPaidKobo" INTEGER NOT NULL DEFAULT 0;

-- Existing open reservations: whoever has confirmed has paid the price on record.
UPDATE "date_reservations" SET "userAPaidKobo" = "costPerPersonKobo"
WHERE "userAConfirmed" = true AND "status" IN ('PENDING', 'RESERVED', 'COMPLETED');

UPDATE "date_reservations" SET "userBPaidKobo" = "costPerPersonKobo"
WHERE "userBConfirmed" = true AND "status" IN ('PENDING', 'RESERVED', 'COMPLETED');

-- Expired reservations were already refunded by the hourly job, so nothing is owed on them.
UPDATE "date_reservations" SET "userAConfirmed" = false, "userBConfirmed" = false
WHERE "status" = 'EXPIRED';
