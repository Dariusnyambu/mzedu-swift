import {
  Package, CalendarCheck, Route, Truck, Boxes, Building2, MapPin, ShieldCheck, Clock, Smartphone,
  Bike, Warehouse, Handshake, FileText, Globe2, PackageCheck, Plane, Bus, type LucideIcon,
} from "lucide-react";

/** Icons selectable for services in the CMS (kept small to avoid bundling all of Lucide). */
export const SERVICE_ICONS: Record<string, LucideIcon> = {
  Package, CalendarCheck, Route, Truck, Boxes, Building2, MapPin, ShieldCheck, Clock, Smartphone,
  Bike, Warehouse, Handshake, FileText, Globe2, PackageCheck, Plane, Bus,
};
export const serviceIcon = (name: string): LucideIcon => SERVICE_ICONS[name] ?? Package;
