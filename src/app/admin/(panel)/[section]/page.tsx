"use client";
import { useParams } from "next/navigation";
import { MENU } from "@/components/admin/menu";
import { List } from "@/components/admin/list";
import { LocalDelivery } from "@/components/admin/local-delivery";
import { Orders } from "@/components/admin/orders";
import { Products } from "@/components/admin/products";
import { PrescriptionRequests } from "@/components/admin/rx";
import * as S from "@/components/admin/sections";
import { useApp } from "@/components/ui";

const Categories = () => <List title="Categories" path="/admin/categories" addLabel="Add category" head={["Name", "Description"]}
  fields={[{ name: "name", label: "Name", required: true }, { name: "description", label: "Description" }]} row={(c) => [c.name, c.description]} />;
const Suppliers = () => <List title="Suppliers" path="/admin/suppliers" addLabel="Add supplier" head={["Name", "Phone", "GSTIN", "Drug licence"]}
  fields={[{ name: "name", label: "Name", required: true }, { name: "phone", label: "Phone" }, { name: "email", label: "Email" }, { name: "gstin", label: "GSTIN" }, { name: "drugLicence", label: "Drug licence" }, { name: "address", label: "Address" }]}
  row={(s) => [s.name, s.phone, s.gstin, s.drugLicence]} />;

const SECTIONS: Record<string, React.ReactNode> = {
  products: <Products />, categories: <Categories />, images: <S.Images />, "csv-import": <S.Import kind="csv" />, "excel-import": <S.Import kind="xlsx" />,
  "csv-export": <S.Export kind="csv" />, "excel-export": <S.Export kind="xlsx" />, barcode: <S.Barcode />, inventory: <S.Inventory />, batches: <S.Batches />, expiry: <S.Expiry />,
  purchases: <S.Purchases />, suppliers: <Suppliers />, customers: <S.Customers />, orders: <Orders key="orders" />, prescriptions: <S.Prescriptions />, "prescription-requests": <PrescriptionRequests />, payments: <S.Payments />,
  invoices: <S.Invoices />, delivery: <Orders key="delivery" delivery />, "local-delivery": <LocalDelivery />, discounts: <S.Discounts />, reports: <S.Reports />, staff: <S.Staff />, branches: <S.Branches />,
  settings: <S.Settings key="store" />, "payment-settings": <S.Settings key="pay" payment />, notifications: <S.Notifications />, logs: <S.Logs />, profile: <S.Profile />,
};

export default function Page() {
  const section = String(useParams().section);
  const { user } = useApp();
  const entry = MENU.find(([slug]) => slug === section);
  if (!entry || !SECTIONS[section]) return <p className="card">Page not found.</p>;
  if (entry[2] && !user?.permissions.includes(entry[2])) return <p className="card">You do not have access to this page.</p>;
  return <div key={section}>{SECTIONS[section]}</div>;
}
