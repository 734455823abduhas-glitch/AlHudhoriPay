const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require("@firebase/rules-unit-testing");
const { test, before, after, beforeEach } = require("node:test");
const fs = require("node:fs");

let testEnv;
const PROJECT_ID = process.env.GCP_PROJECT || "demo-no-project";
const ALICE_UID = "alice_uid_001";
const BOB_UID = "bob_uid_002";
const ADMIN_UID = "admin_uid_999";

const [emulatorHost, emulatorPortStr] = (process.env.FIRESTORE_EMULATOR_HOST || "127.0.0.1:8085").split(":");
const emulatorPort = parseInt(emulatorPortStr, 10);

before(async () => {
  const rules = fs.readFileSync("./firestore.rules", "utf8");
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: emulatorHost,
      port: emulatorPort,
    },
  });
});

after(async () => {
  if (testEnv) await testEnv.cleanup();
});

beforeEach(async () => {
  if (testEnv) await testEnv.clearFirestore();
});

test("Unauthenticated users are blocked from all collections", async () => {
  const unauthDb = testEnv.unauthenticatedContext().firestore();
  await assertFails(unauthDb.collection("users").doc(ALICE_UID).get());
  await assertFails(unauthDb.collection("catalog_packages").where("enabled", "==", true).get());
  await assertFails(unauthDb.collection("users").doc(ALICE_UID).collection("wallets").doc("primary").get());
});

test("User profile creation, cross-user PII isolation, and accountStatus protection", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID, { email: "alice@example.com", email_verified: true }).firestore();
  const bobDb = testEnv.authenticatedContext(BOB_UID, { email: "bob@example.com", email_verified: true }).firestore();
  const now = new Date(Date.now() - 2000);

  // Valid profile creation succeeds
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).set({
      userId: ALICE_UID,
      fullName: "علي الحذوري",
      phone: "771234567",
      priceRegion: "SANAA",
      accountStatus: "ACTIVE",
      phoneVerified: true,
      pinConfigured: false,
      createdAt: now,
      updatedAt: now,
    })
  );

  // Shadow field or BLOCKED self-registration fails
  await assertFails(
    bobDb.collection("users").doc(BOB_UID).set({
      userId: BOB_UID,
      fullName: "بوب",
      phone: "731234567",
      priceRegion: "ADEN",
      accountStatus: "BLOCKED",
      phoneVerified: false,
      pinConfigured: false,
      isAdmin: true,
      createdAt: now,
      updatedAt: now,
    })
  );

  // Bob cannot read Alice's PII profile or list users
  await assertFails(bobDb.collection("users").doc(ALICE_UID).get());
  await assertFails(bobDb.collection("users").get());

  // Alice can update allowed fields, but CANNOT alter accountStatus
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).update({
      fullName: "علي محمد الحذوري",
      updatedAt: new Date(Date.now() - 1000),
    })
  );
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).update({
      accountStatus: "BLOCKED",
      updatedAt: new Date(Date.now() - 1000),
    })
  );
});

test("Zero-Trust Financial Protection: User cannot forge wallet balance or self-approve deposits/orders", async () => {
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  const now = new Date(Date.now() - 2000);

  // User CAN initialize an empty 0-balance wallet
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).collection("wallets").doc("primary").set({
      userId: ALICE_UID,
      currency: "YER",
      availableFils: 0,
      heldFils: 0,
      totalDepositedFils: 0,
      totalSpentFils: 0,
      totalRefundedFils: 0,
      createdAt: now,
      updatedAt: now,
    })
  );

  // User CANNOT update their own wallet balance!
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).collection("wallets").doc("primary").update({
      availableFils: 99999900,
      updatedAt: new Date(Date.now() - 1000),
    })
  );

  // User CANNOT create a non-zero wallet!
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).collection("wallets").doc("secondary").set({
      userId: ALICE_UID,
      currency: "YER",
      availableFils: 500000,
      heldFils: 0,
      totalDepositedFils: 500000,
      totalSpentFils: 0,
      totalRefundedFils: 0,
      createdAt: now,
      updatedAt: now,
    })
  );

  // User CAN submit deposit request as UNDER_REVIEW, CANNOT submit as APPROVED
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).collection("deposit_requests").doc("dep_1").set({
      userId: ALICE_UID,
      referenceNo: "DEP-1001",
      methodCode: "KURAIMI",
      amountFils: 1000000,
      providerTxnRef: "KRM-889900",
      status: "UNDER_REVIEW",
      createdAt: now,
      updatedAt: now,
    })
  );
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).collection("deposit_requests").doc("dep_2").set({
      userId: ALICE_UID,
      referenceNo: "DEP-1002",
      methodCode: "KURAIMI",
      amountFils: 1000000,
      providerTxnRef: "KRM-889901",
      status: "APPROVED",
      createdAt: now,
      updatedAt: now,
    })
  );
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).collection("deposit_requests").doc("dep_1").update({
      status: "APPROVED",
      updatedAt: new Date(Date.now() - 1000),
    })
  );

  // User CAN submit recharge order as NEW, CANNOT mark SUCCESS themselves
  await assertSucceeds(
    aliceDb.collection("users").doc(ALICE_UID).collection("recharge_orders").doc("ord_1").set({
      userId: ALICE_UID,
      referenceNo: "ORD-1001",
      idempotencyKey: "idem_key_12345678",
      operatorCode: "YM",
      serviceCategory: "BALANCE",
      targetPhone: "771234567",
      priceRegion: "SANAA",
      sellPriceFils: 100000,
      commissionFils: 1500,
      discountFils: 0,
      totalChargedFils: 101500,
      status: "NEW",
      createdAt: now,
      updatedAt: now,
    })
  );
  await assertFails(
    aliceDb.collection("users").doc(ALICE_UID).collection("recharge_orders").doc("ord_1").update({
      status: "SUCCESS",
      updatedAt: new Date(Date.now() - 1000),
    })
  );
});

test("Catalog query alignment & Email Spoofing protection for admin access", async () => {
  const now = new Date(Date.now() - 2000);
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await ctx.firestore().collection("catalog_packages").doc("pkg_ym_1").set({
      operatorCode: "YM",
      category: "INTERNET",
      period: "WEEKLY",
      nameAr: "باقة أسبوعية",
      priceSanaaFils: 95000,
      priceAdenFils: 190000,
      enabled: true,
      updatedAt: now,
    });
  });

  // Spoofed unverified admin email MUST fail
  const spoofAdminDb = testEnv.authenticatedContext(BOB_UID, {
    email: "734455823abduhas@gmail.com",
    email_verified: false,
  }).firestore();
  await assertFails(
    spoofAdminDb.collection("catalog_packages").doc("pkg_hack").set({
      operatorCode: "YM",
      category: "INTERNET",
      period: "DAILY",
      nameAr: "باقة مزيفة",
      priceSanaaFils: 100,
      priceAdenFils: 100,
      enabled: true,
      updatedAt: now,
    })
  );

  // Verified admin succeeds
  const realAdminDb = testEnv.authenticatedContext(ADMIN_UID, {
    email: "734455823abduhas@gmail.com",
    email_verified: true,
  }).firestore();
  await assertSucceeds(
    realAdminDb.collection("catalog_packages").doc("pkg_ym_2").set({
      operatorCode: "YM",
      category: "INTERNET",
      period: "MONTHLY",
      nameAr: "باقة شهرية",
      priceSanaaFils: 260000,
      priceAdenFils: 520000,
      enabled: true,
      updatedAt: now,
    })
  );

  // Client filtered query succeeds; unfiltered query fails
  const aliceDb = testEnv.authenticatedContext(ALICE_UID).firestore();
  await assertSucceeds(aliceDb.collection("catalog_packages").where("enabled", "==", true).get());
  await assertFails(aliceDb.collection("catalog_packages").get());
});
