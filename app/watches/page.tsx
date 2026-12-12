import { Storefront } from "../Storefront";
import { watchesMetadata } from "@/lib/site-metadata";

export const metadata = watchesMetadata;

export default function WatchesPage() {
  return <Storefront store="watches" />;
}
