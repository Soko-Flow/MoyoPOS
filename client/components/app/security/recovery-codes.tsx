"use client";

import { useState } from "react";
import { CheckIcon, CopyIcon, DownloadIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DialogBody, DialogFooter } from "@/components/ui/dialog";

export function RecoveryCodes({
  codes,
  onDone,
}: {
  codes: string[];
  onDone: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const text = codes.join("\n");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  function download() {
    const blob = new Blob(
      [`MarketFlow backup codes\nEach code works once.\n\n${text}\n`],
      { type: "text/plain" },
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "marketflow-backup-codes.txt";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <>
      <DialogBody>
        <p className="text-xs text-muted-foreground">
          Save these backup codes somewhere safe. Each one works once if you
          lose access to your phone or email. You won&apos;t see them again.
        </p>
        <ol className="grid grid-cols-2 gap-x-6 gap-y-1.5 border bg-muted/30 p-4 font-mono text-sm">
          {codes.map((code) => (
            <li key={code} className="tabular-nums">
              {code}
            </li>
          ))}
        </ol>
      </DialogBody>
      <DialogFooter className="sm:justify-between">
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={() => void copy()}>
            {copied ? <CheckIcon /> : <CopyIcon />}
            {copied ? "Copied" : "Copy"}
          </Button>
          <Button type="button" variant="outline" onClick={download}>
            <DownloadIcon />
            Download
          </Button>
        </div>
        <Button type="button" onClick={onDone}>
          I&apos;ve saved my codes
        </Button>
      </DialogFooter>
    </>
  );
}
