const { parseArgs } = require("node:util");
const { getPrisma, disconnectPrisma } = require("../src/lib/database");
const { email, text, password } = require("../src/utils/validators");
const { hashPassword } = require("../src/modules/auth/utils/password");
const { recordEvent } = require("../src/modules/security/security.service");
const { ROLES } = require("../src/modules/admin/admin.roles");

function askHidden(question) {
  const { stdin, stdout } = process;
  if (!stdin.isTTY) {
    throw new Error("Run this in a terminal: the password is typed, not piped");
  }
  return new Promise((resolve, reject) => {
    let value = "";
    const finish = (err) => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.off("data", onData);
      stdout.write("\n");
      if (err) reject(err);
      else resolve(value);
    };
    const onData = (chunk) => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") return finish();
        if (ch === "\u0003") return finish(new Error("Cancelled"));
        if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
        else value += ch;
      }
    };
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.setEncoding("utf8");
    stdin.resume();
    stdin.on("data", onData);
  });
}

async function askPassword() {
  const first = await askHidden("Password (15–128 characters): ");
  const checked = password.safeParse(first);
  if (!checked.success) throw new Error(checked.error.issues[0].message);
  if ((await askHidden("Repeat the password: ")) !== first) {
    throw new Error("The passwords don't match");
  }
  return await hashPassword(first);
}

async function main() {
  const { values } = parseArgs({
    options: {
      email: { type: "string" },
      name: { type: "string" },
      "reset-password": { type: "boolean", default: false },
    },
  });
  const parsedEmail = email.safeParse(values.email ?? "");
  if (!parsedEmail.success) {
    throw new Error("Pass --email, for example --email admin@marketflows.com");
  }
  const address = parsedEmail.data;

  const prisma = getPrisma();
  const role = await prisma.role.findUnique({
    where: { key: ROLES.SYSTEM_ADMIN },
    select: { id: true },
  });
  if (!role) {
    throw new Error(
      "The SYSTEM_ADMIN role is missing: run prisma:deploy first",
    );
  }

  const existing = await prisma.user.findUnique({
    where: { email: address },
    select: { id: true, status: true, role: { select: { key: true } } },
  });

  if (!existing) {
    const name = text(100).safeParse(values.name ?? "");
    if (!name.success)
      throw new Error('Pass --name, for example --name "Jane"');
    const passwordHash = await askPassword();
    const user = await prisma.user.create({
      data: {
        name: name.data,
        email: address,
        passwordHash,
        status: "ACTIVE",
        emailVerifiedAt: new Date(),
        roleId: role.id,
      },
      select: { id: true },
    });
    await recordEvent("user_created", {
      userId: user.id,
      metadata: { method: "SCRIPT" },
    });
    await recordEvent("authz_change", {
      userId: user.id,
      target: { type: "user", id: user.id },
      metadata: { from: null, to: ROLES.SYSTEM_ADMIN },
    });
    console.warn(`Created system admin ${address}.`);
  } else {
    if (existing.status === "SUSPENDED") {
      throw new Error("This account is suspended. Reactivate it first.");
    }
    const data = {
      roleId: role.id,
      status: "ACTIVE",
      ...(existing.status === "PENDING_EMAIL" && {
        emailVerifiedAt: new Date(),
      }),
      ...(values["reset-password"] && { passwordHash: await askPassword() }),
    };
    await prisma.user.update({ where: { id: existing.id }, data });

    const from = existing.role?.key ?? null;
    if (from !== ROLES.SYSTEM_ADMIN) {
      await recordEvent("authz_change", {
        userId: existing.id,
        target: { type: "user", id: existing.id },
        metadata: { from, to: ROLES.SYSTEM_ADMIN },
      });
    }
    console.warn(`${address} is a system admin.`);
  }

  console.warn(
    "Next: sign in, add a passkey or turn on an authenticator app, then sign in again with it. " +
      "Admin routes need a passkey or two-factor sign-in, and approvals need a passkey or authenticator app.",
  );
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(disconnectPrisma);
