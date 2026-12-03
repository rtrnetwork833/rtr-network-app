"use client";

import { useRouter } from "next/navigation";
import { ChevronRight } from "lucide-react";

export default function UpgradesInfoBackButton() {
  const router = useRouter();

  const goBack = () => {
    if (window.history.length > 1) {
      router.back();
    } else {
      router.push("/");
    }
  };

  return (
    <button className="settings-back" type="button" onClick={goBack} aria-label="Return to store">
      <ChevronRight size={20} />
    </button>
  );
}
