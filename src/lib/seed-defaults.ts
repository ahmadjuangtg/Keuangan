import {
  CategoryGroupType,
  CategoryType,
  WalletType,
  WorkspaceType,
} from "@/types/finance";

export interface SeedWalletTemplate {
  name: string;
  type: WalletType;
  initial_balance: number;
  color: string;
  is_default: boolean;
}

export interface SeedCategoryTemplate {
  name: string;
  type: CategoryType;
  group_type: CategoryGroupType;
  color: string;
}

export function getDefaultWalletsForType(
  workspaceType: WorkspaceType
): SeedWalletTemplate[] {
  if (workspaceType === "business") {
    return [
      {
        name: "Rekening Operasional (BCA)",
        type: "bank",
        initial_balance: 0,
        color: "blue",
        is_default: true,
      },
      {
        name: "Kas Kecil (Tunai)",
        type: "cash",
        initial_balance: 0,
        color: "emerald",
        is_default: false,
      },
      {
        name: "QRIS / Merchant Wallet",
        type: "ewallet",
        initial_balance: 0,
        color: "violet",
        is_default: false,
      },
    ];
  }

  return [
    {
      name: "Rekening Utama (BCA)",
      type: "bank",
      initial_balance: 0,
      color: "blue",
      is_default: true,
    },
    {
      name: "Dompet Tunai",
      type: "cash",
      initial_balance: 0,
      color: "emerald",
      is_default: false,
    },
    {
      name: "GoPay / E-Wallet",
      type: "ewallet",
      initial_balance: 0,
      color: "cyan",
      is_default: false,
    },
  ];
}

export function getDefaultCategoriesForType(
  workspaceType: WorkspaceType
): SeedCategoryTemplate[] {
  if (workspaceType === "business") {
    return [
      {
        name: "Pendapatan Jasa / Proyek",
        type: "income",
        group_type: "revenue",
        color: "emerald",
      },
      {
        name: "Pendapatan Lain-lain",
        type: "income",
        group_type: "non_operational",
        color: "teal",
      },
      {
        name: "Operasional & Perlengkapan",
        type: "expense",
        group_type: "operational",
        color: "amber",
      },
      {
        name: "Listrik, Internet & Sewa",
        type: "expense",
        group_type: "operational",
        color: "blue",
      },
      {
        name: "Gaji & Fee Tim",
        type: "expense",
        group_type: "operational",
        color: "indigo",
      },
      {
        name: "Iklan & Marketing",
        type: "expense",
        group_type: "operational",
        color: "rose",
      },
      {
        name: "Transport & Meeting",
        type: "expense",
        group_type: "operational",
        color: "orange",
      },
      {
        name: "Pajak & Biaya Admin Bank",
        type: "expense",
        group_type: "non_operational",
        color: "slate",
      },
    ];
  }

  return [
    {
      name: "Gaji & Penghasilan Utama",
      type: "income",
      group_type: "personal",
      color: "emerald",
    },
    {
      name: "Bonus & Hasil Sampingan",
      type: "income",
      group_type: "personal",
      color: "teal",
    },
    {
      name: "Makan & Minum",
      type: "expense",
      group_type: "personal",
      color: "orange",
    },
    {
      name: "Belanja Kebutuhan Harian",
      type: "expense",
      group_type: "personal",
      color: "amber",
    },
    {
      name: "Transportasi & BBM",
      type: "expense",
      group_type: "personal",
      color: "blue",
    },
    {
      name: "Tagihan, Listrik & Internet",
      type: "expense",
      group_type: "personal",
      color: "indigo",
    },
    {
      name: "Hiburan & Gaya Hidup",
      type: "expense",
      group_type: "personal",
      color: "violet",
    },
    {
      name: "Kesehatan & Keluarga",
      type: "expense",
      group_type: "personal",
      color: "rose",
    },
  ];
}
