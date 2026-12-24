import { cn } from "@/lib/utils";
import type { TemplateFix, TemplateIssue } from "../../lib/template-rules";

/** Avisos de um campo, logo abaixo dele. */
export function TemplateIssues({
  issues,
  onFix,
}: {
  issues: TemplateIssue[];
  onFix?: (action: TemplateFix) => void;
}) {
  if (issues.length === 0) return null;
  return (
    <ul className="flex flex-col gap-1 text-xs" role="status">
      {issues.map((issue) => (
        <li
          key={issue.message}
          className={cn(issue.kind === "warning" ? "text-warning" : "text-destructive")}
        >
          {issue.message}
          {issue.fix && onFix && (
            <button
              type="button"
              className="ml-1.5 font-medium underline underline-offset-2"
              onClick={() => issue.fix && onFix(issue.fix.action)}
            >
              {issue.fix.label}
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
