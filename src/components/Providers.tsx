"use client";

import type { ReactNode } from "react";
import { PwaRegister } from "@/components/PwaRegister";
import { FileHandoffProvider } from "@/context/FileHandoffContext";
import { UserPrefsProvider } from "@/context/UserPrefsContext";

export function Providers({ children }: { children: ReactNode }) {
  return (
    <UserPrefsProvider>
      <FileHandoffProvider>
        <PwaRegister />
        {children}
      </FileHandoffProvider>
    </UserPrefsProvider>
  );
}
