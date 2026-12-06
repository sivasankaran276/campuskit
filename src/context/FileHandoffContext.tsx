"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

export interface StagedData {
  files: File[];
  text: string | null;
}

export interface SetStagedDataInput {
  files?: File[];
  text?: string | null;
}

export interface FileHandoffContextValue {
  stagedFiles: File[];
  stagedText: string | null;
  hasStagedData: boolean;
  setStagedData: (data: SetStagedDataInput) => void;
  consumeStagedData: () => StagedData;
  clearStagedData: () => void;
}

const FileHandoffContext = createContext<FileHandoffContextValue | null>(null);

export function FileHandoffProvider({ children }: { children: ReactNode }) {
  const [stagedFiles, setStagedFiles] = useState<File[]>([]);
  const [stagedText, setStagedText] = useState<string | null>(null);
  const stagedRef = useRef<StagedData>({ files: [], text: null });

  const setStagedData = useCallback((data: SetStagedDataInput) => {
    const nextFiles = data.files ? [...data.files] : [];
    const nextText = data.text ?? null;
    stagedRef.current = { files: nextFiles, text: nextText };
    setStagedFiles(nextFiles);
    setStagedText(nextText);
  }, []);

  const clearStagedData = useCallback(() => {
    if (
      stagedRef.current.files.length === 0 &&
      stagedRef.current.text === null
    ) {
      return;
    }
    stagedRef.current = { files: [], text: null };
    setStagedFiles([]);
    setStagedText(null);
  }, []);

  const consumeStagedData = useCallback((): StagedData => {
    const current = stagedRef.current;
    if (current.files.length > 0 || current.text !== null) {
      stagedRef.current = { files: [], text: null };
      setStagedFiles([]);
      setStagedText(null);
    }
    return {
      files: current.files,
      text: current.text,
    };
  }, []);

  const value = useMemo<FileHandoffContextValue>(
    () => ({
      stagedFiles,
      stagedText,
      hasStagedData: stagedFiles.length > 0 || stagedText !== null,
      setStagedData,
      consumeStagedData,
      clearStagedData,
    }),
    [stagedFiles, stagedText, setStagedData, consumeStagedData, clearStagedData]
  );

  return (
    <FileHandoffContext.Provider value={value}>
      {children}
    </FileHandoffContext.Provider>
  );
}

export function useFileHandoff(): FileHandoffContextValue {
  const context = useContext(FileHandoffContext);
  if (!context) {
    throw new Error(
      "useFileHandoff must be used within a FileHandoffProvider"
    );
  }
  return context;
}
