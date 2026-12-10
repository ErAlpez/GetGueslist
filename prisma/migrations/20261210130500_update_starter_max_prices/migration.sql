UPDATE "Plan"
SET
    "monthlyPriceCents" = 99,
    "yearlyPriceCents" = 990,
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "code" = 'STARTER';

UPDATE "Plan"
SET
    "monthlyPriceCents" = 299,
    "yearlyPriceCents" = 2990,
    "updatedAt" = CURRENT_TIMESTAMP
WHERE "code" = 'PROFESSIONAL';
