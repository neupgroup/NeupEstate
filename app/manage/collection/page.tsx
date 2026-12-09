import { redirect } from "next/navigation";

// Preserve the previous singular management URL.
export default function LegacyCollectionPage() {
    redirect("/manage/collections");
}
