-- The built-in business roles (spec section 3.2). OWNER was seeded by
-- 20261204115258_companies. Permissions live in code (company.roles.js).
INSERT INTO "roles" ("id", "key", "name", "type", "isBuiltIn")
VALUES
  (gen_random_uuid()::text, 'MANAGER', 'Manager', 'BUSINESS', true),
  (gen_random_uuid()::text, 'SUPERVISOR', 'Supervisor', 'BUSINESS', true),
  (gen_random_uuid()::text, 'CASHIER', 'Cashier', 'BUSINESS', true),
  (gen_random_uuid()::text, 'ATTENDANT', 'Attendant', 'BUSINESS', true),
  (gen_random_uuid()::text, 'STOCKIST', 'Stock keeper', 'BUSINESS', true),
  (gen_random_uuid()::text, 'ACCOUNTANT', 'Accountant', 'BUSINESS', true),
  (gen_random_uuid()::text, 'RECEPTIONIST', 'Receptionist', 'BUSINESS', true),
  (gen_random_uuid()::text, 'KITCHEN_STAFF', 'Kitchen / Bar staff', 'BUSINESS', true),
  (gen_random_uuid()::text, 'AUDITOR', 'Auditor', 'BUSINESS', true)
ON CONFLICT ("key") DO NOTHING;
