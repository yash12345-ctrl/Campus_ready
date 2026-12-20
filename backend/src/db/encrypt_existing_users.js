'use strict';
require('dotenv').config({ path: require('path').resolve(__dirname, '../../.env') });
const { PrismaClient } = require('@prisma/client');
const { isEncrypted, encryptField, decryptField, hashEmail, hashPhone } = require('../utils/crypto');

const rawPrisma = new PrismaClient();

async function encryptExistingUsers() {
  const users = await rawPrisma.user.findMany({
    select: {
      id: true,
      reg_no: true,
      display_name: true,
      email: true,
      email_hash: true,
      phone: true,
      phone_hash: true,
      college: true
    }
  });

  let updatedCount = 0;

  for (const u of users) {
    const patch = {};

    if (u.display_name && !isEncrypted(u.display_name)) {
      patch.display_name = encryptField(u.display_name);
    }

    if (u.email) {
      const plainEmail = isEncrypted(u.email) ? decryptField(u.email) : u.email.trim().toLowerCase();
      if (!isEncrypted(u.email)) {
        patch.email = encryptField(plainEmail);
      }
      const expectedEmailHash = hashEmail(plainEmail);
      if (u.email_hash !== expectedEmailHash) {
        patch.email_hash = expectedEmailHash;
      }
    }

    if (u.phone) {
      const plainPhone = isEncrypted(u.phone) ? decryptField(u.phone) : u.phone.trim();
      if (!isEncrypted(u.phone)) {
        patch.phone = encryptField(plainPhone);
      }
      const expectedPhoneHash = hashPhone(plainPhone);
      if (u.phone_hash !== expectedPhoneHash) {
        patch.phone_hash = expectedPhoneHash;
      }
    }

    if (u.college && !isEncrypted(u.college)) {
      patch.college = encryptField(u.college);
    }

    if (Object.keys(patch).length > 0) {
      await rawPrisma.user.update({
        where: { id: u.id },
        data: patch
      });
      updatedCount++;
    }
  }

  console.log(`✓ Checked ${users.length} user record(s); encrypted/indexed ${updatedCount} record(s) with AES-256-GCM + HMAC-SHA256.`);
}

encryptExistingUsers()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('❌ Encryption migration failed:', err);
    process.exit(1);
  })
  .finally(() => rawPrisma.$disconnect());
