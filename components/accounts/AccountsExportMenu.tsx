"use client";

import { Download, FileDown, FileSpreadsheet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ACCOUNTS_ACTION_BUTTON_CLASS } from "@/lib/accounts/accounts-typography";

export interface AccountsExportMenuProps {
  onExcel?: () => void;
  onPdf?: () => void;
  onCsv?: () => void;
  /** Optional item-wise Excel export (shown as a separate menu action). */
  onExcelItemWise?: () => void;
  /** Optional item-wise PDF export (shown as a separate menu action). */
  onPdfItemWise?: () => void;
  disabled?: boolean;
  /** Shown on hover when the trigger is disabled (wraps trigger for browser tooltip support). */
  disabledTitle?: string;
  label?: string;
}

export function AccountsExportMenu({
  onExcel,
  onPdf,
  onCsv,
  onExcelItemWise,
  onPdfItemWise,
  disabled,
  disabledTitle,
  label = "Export",
}: AccountsExportMenuProps) {
  const handleExcel = onExcel ?? onCsv;
  // Only show PDF when an explicit PDF handler is provided — never fall back to CSV/Excel.
  const handlePdf = onPdf;
  const hasItemWise = Boolean(onExcelItemWise || onPdfItemWise);

  if (!handleExcel && !handlePdf && !onCsv && !hasItemWise) return null;

  const menu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={cn(ACCOUNTS_ACTION_BUTTON_CLASS, "text-xs px-2.5")}
          disabled={disabled}
        >
          <Download className="w-4 h-4" /> {label}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className={hasItemWise ? "w-56" : "w-40"}>
        {handleExcel && (
          <DropdownMenuItem className="text-xs gap-2" onClick={handleExcel}>
            <FileSpreadsheet className="w-4 h-4" />
            {hasItemWise ? "Excel (Document-wise)" : "Export Excel"}
          </DropdownMenuItem>
        )}
        {handlePdf && (
          <DropdownMenuItem className="text-xs gap-2" onClick={handlePdf}>
            <FileDown className="w-4 h-4" />
            {hasItemWise ? "PDF (Document-wise)" : "Export PDF"}
          </DropdownMenuItem>
        )}
        {onExcelItemWise && (
          <DropdownMenuItem className="text-xs gap-2" onClick={onExcelItemWise}>
            <FileSpreadsheet className="w-4 h-4" /> Excel (Item-wise)
          </DropdownMenuItem>
        )}
        {onPdfItemWise && (
          <DropdownMenuItem className="text-xs gap-2" onClick={onPdfItemWise}>
            <FileDown className="w-4 h-4" /> PDF (Item-wise)
          </DropdownMenuItem>
        )}
        {onCsv && (
          <DropdownMenuItem className="text-xs gap-2" onClick={onCsv}>
            <Download className="w-4 h-4" /> Export CSV
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  if (disabled && disabledTitle) {
    return (
      <span className="inline-flex" title={disabledTitle}>
        {menu}
      </span>
    );
  }

  return menu;
}
