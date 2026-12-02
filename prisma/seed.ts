import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { ensureOrganizationDefaultRoles } from "../src/lib/access/default-roles";

const prisma = new PrismaClient();

const lookupDefinitions = [
  {
    key: "USER_STATUS",
    name: "وضعیت کاربر",
    items: [
      ["ACTIVE", "فعال", 1, true],
      ["INACTIVE", "غیرفعال", 2, false],
      ["SUSPENDED", "مسدود", 3, false]
    ]
  },
  {
    key: "ORGANIZATION_STATUS",
    name: "وضعیت مجموعه",
    items: [
      ["ACTIVE", "فعال", 1, true],
      ["INACTIVE", "غیرفعال", 2, false],
      ["SUSPENDED", "تعلیق‌شده", 3, false]
    ]
  },
  {
    key: "MEMBERSHIP_STATUS",
    name: "وضعیت عضویت",
    items: [
      ["ACTIVE", "فعال", 1, true],
      ["INACTIVE", "غیرفعال", 2, false]
    ]
  },
  {
    key: "ORGANIZATION_TYPE",
    name: "نوع مجموعه",
    items: [
      ["ENTERTAINMENT", "مجموعه تفریحی", 1, true],
      ["AMUSEMENT_PARK", "شهربازی", 2, false],
      ["BOWLING", "بولینگ", 3, false],
      ["PLAY_CENTER", "مرکز بازی و سرگرمی", 4, false]
    ]
  }
] as const;

const actionDefinitions = [
  ["view", "مشاهده"],
  ["create", "ایجاد"],
  ["edit", "ویرایش"],
  ["delete", "حذف"],
  ["export", "خروجی گرفتن"],
  ["manage", "مدیریت"],
  ["assign_roles", "تخصیص نقش"],
  ["reset_password", "بازنشانی رمز عبور"],
  ["open", "گشایش صندوق"],
  ["close", "بستن صندوق"]
] as const;

const moduleDefinitions = [
  {
    key: "dashboard",
    name: "داشبورد",
    description: "نمای کلی و اطلاعات مدیریتی",
    icon: "layout-dashboard",
    resources: [["overview", "نمای کلی", ["view"]]]
  },
  {
    key: "organizations",
    name: "مدیریت مجموعه‌ها",
    description: "ایجاد و مدیریت مجموعه‌های مستقل",
    icon: "building-2",
    resources: [["organizations", "مجموعه‌ها", ["view", "create", "edit", "delete"]]]
  },
  {
    key: "users",
    name: "مدیریت کاربران",
    description: "مدیریت حساب‌ها و عضویت کاربران",
    icon: "users",
    resources: [["users", "کاربران", ["view", "create", "edit", "delete", "export", "reset_password"]], ["memberships", "عضویت‌ها", ["view", "create", "edit", "delete", "assign_roles"]]]
  },
  {
    key: "access",
    name: "نقش‌ها و دسترسی‌ها",
    description: "مدیریت نقش‌ها و مجوزهای سامانه",
    icon: "shield-check",
    resources: [["roles", "نقش‌ها", ["view", "create", "edit", "delete"]], ["permissions", "مجوزها", ["view", "manage"]]]
  },
  {
    key: "lookups",
    name: "اطلاعات پایه",
    description: "مدیریت گروه‌ها و مقادیر اطلاعات پایه",
    icon: "list-tree",
    resources: [["lookup_groups", "گروه‌های اطلاعات پایه", ["view", "create", "edit", "delete"]], ["lookup_items", "مقادیر اطلاعات پایه", ["view", "create", "edit", "delete"]]]
  },
  {
    key: "sales",
    name: "فروش روزانه",
    description: "ثبت فروش روزانه و مدیریت اقلام فروش",
    icon: "receipt",
    resources: [["daily_sales", "فروش روزانه قدیمی", ["view", "create", "edit", "delete", "export"]], ["sales_items", "اقلام فروش", ["view", "create", "edit", "delete"]], ["excel_profiles", "قالب‌های اکسل", ["view", "create", "edit"]], ["customers", "مشتریان", ["view", "create", "edit"]], ["invoices", "فاکتورها و پذیرش", ["view", "create", "edit", "delete"]], ["cash_registers", "صندوق روزانه", ["view", "open", "close"]]]
  },
  {
    key: "settings",
    name: "تنظیمات",
    description: "تنظیمات عمومی و اختصاصی مجموعه",
    icon: "settings",
    resources: [["organization_settings", "تنظیمات مجموعه", ["view", "edit"]], ["system_settings", "تنظیمات سامانه", ["view", "edit"]]]
  }
] as const;

async function main() {
  await prisma.$executeRaw`UPDATE "User" SET "fullName" = trim(concat_ws(' ', "firstName", "lastName")) WHERE "fullName" = ''`;
  const lookupIds = new Map<string, string>();

  for (const definition of lookupDefinitions) {
    const group = await prisma.lookupGroup.upsert({
      where: { key: definition.key },
      update: { name: definition.name, isActive: true, isSystem: true },
      create: { key: definition.key, name: definition.name, isSystem: true }
    });

    for (const [key, value, sortOrder, isDefault] of definition.items) {
      const item = await prisma.lookupItem.upsert({
        where: { groupId_key: { groupId: group.id, key } },
        update: { value, sortOrder, isDefault, isActive: true },
        create: { groupId: group.id, key, value, sortOrder, isDefault, isActive: true }
      });
      lookupIds.set(`${definition.key}.${key}`, item.id);
    }
  }

  for (const [key, name] of actionDefinitions) {
    await prisma.action.upsert({
      where: { key },
      update: { name, isActive: true },
      create: { key, name }
    });
  }

  for (const moduleDefinition of moduleDefinitions) {
    const module = await prisma.module.upsert({
      where: { key: moduleDefinition.key },
      update: {
        name: moduleDefinition.name,
        description: moduleDefinition.description,
        icon: moduleDefinition.icon,
        isActive: true,
        isCore: true
      },
      create: {
        key: moduleDefinition.key,
        name: moduleDefinition.name,
        description: moduleDefinition.description,
        icon: moduleDefinition.icon,
        isCore: true
      }
    });

    for (const [resourceKey, resourceName, actionKeys] of moduleDefinition.resources) {
      const resource = await prisma.moduleResource.upsert({
        where: { moduleId_key: { moduleId: module.id, key: resourceKey } },
        update: { name: resourceName, isActive: true },
        create: { moduleId: module.id, key: resourceKey, name: resourceName }
      });

      for (const actionKey of actionKeys) {
        const action = await prisma.action.findUniqueOrThrow({ where: { key: actionKey } });
        const permissionKey = `${moduleDefinition.key}.${resourceKey}.${actionKey}`;
        await prisma.permission.upsert({
          where: { key: permissionKey },
          update: {
            resourceId: resource.id,
            actionId: action.id,
            name: `${resourceName} - ${action.name}`,
            isActive: true
          },
          create: {
            resourceId: resource.id,
            actionId: action.id,
            key: permissionKey,
            name: `${resourceName} - ${action.name}`
          }
        });
      }
    }
  }

  const allOrganizationsForRoles = await prisma.organization.findMany({ where: { deletedAt: null }, select: { id: true } });
  for (const organization of allOrganizationsForRoles) {
    await prisma.$transaction((tx) => ensureOrganizationDefaultRoles(tx, organization.id));
  }

  const salesModule = await prisma.module.findUnique({ where: { key: "sales" } });
  if (salesModule) {
    const organizations = await prisma.organization.findMany({ where: { deletedAt: null }, select: { id: true } });
    for (const organization of organizations) {
      await prisma.organizationModule.upsert({
        where: { organizationId_moduleId: { organizationId: organization.id, moduleId: salesModule.id } },
        update: {},
        create: { organizationId: organization.id, moduleId: salesModule.id, isEnabled: true }
      });
    }
  }

  // Initialize report groups independently for each organization.
  // Sales items use only SalesReportCategory; no global lookup category is involved.
  const defaultReportCategories = ["بازی حرکتی", "کافه", "بازی فکری", "بلیت و ورودی", "جشن و مناسبت", "سایر"];
  const organizationsForCategories = await prisma.organization.findMany({ where: { deletedAt: null }, select: { id: true } });
  for (const organization of organizationsForCategories) {
    for (const [index, name] of defaultReportCategories.entries()) {
      await prisma.salesReportCategory.upsert({
        where: { organizationId_name: { organizationId: organization.id, name } },
        update: {},
        create: { organizationId: organization.id, name, sortOrder: index + 1 }
      });
    }
  }

  const scopes = [
    ["organization", "تمام اطلاعات مجموعه"],
    ["assigned", "اطلاعات اختصاص‌یافته"],
    ["self", "اطلاعات متعلق به خود کاربر"]
  ] as const;
  for (const [key, name] of scopes) {
    await prisma.dataScopeType.upsert({
      where: { key },
      update: { name, isActive: true },
      create: { key, name }
    });
  }

  await prisma.systemSetting.upsert({
    where: { key: "portal.name" },
    update: { value: "پورتال مدیریت مجموعه‌های تفریحی" },
    create: { key: "portal.name", value: "پورتال مدیریت مجموعه‌های تفریحی", description: "نام نمایشی سامانه" }
  });
  await prisma.systemSetting.upsert({
    where: { key: "portal.default_locale" },
    update: { value: "fa-IR" },
    create: { key: "portal.default_locale", value: "fa-IR", description: "زبان پیش‌فرض سامانه" }
  });

  const username = process.env.SEED_ADMIN_USERNAME;
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (username && password) {
    if (password.length < 8) {
      throw new Error("SEED_ADMIN_PASSWORD must be at least 8 characters long.");
    }
    const passwordHash = await bcrypt.hash(password, 12);
    await prisma.user.upsert({
      where: { username },
      update: {},
      create: {
        username,
        email: process.env.SEED_ADMIN_EMAIL || null,
        fullName: `${process.env.SEED_ADMIN_FIRST_NAME || "مدیر"} ${process.env.SEED_ADMIN_LAST_NAME || "سامانه"}`.trim(),
        firstName: `${process.env.SEED_ADMIN_FIRST_NAME || "مدیر"} ${process.env.SEED_ADMIN_LAST_NAME || "سامانه"}`.trim(),
        lastName: "",
        passwordHash,
        isSystemAdmin: true,
        statusId: lookupIds.get("USER_STATUS.ACTIVE")
      }
    });
    console.info(`System administrator '${username}' is ready (existing account was not modified).`);
  } else {
    console.info("No initial system administrator created. Set SEED_ADMIN_USERNAME and SEED_ADMIN_PASSWORD to create one.");
  }

  console.info("Seed completed successfully.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
