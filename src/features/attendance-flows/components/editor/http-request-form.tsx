"use client";

// Configuração do bloco "Requisição HTTP" no FlowAstro (spec 0168): o mesmo passo das automações, com saída de falha.
import { XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import {
  AI_SUMMARY_PLACEHOLDER,
  DEFAULT_HTTP_RESPONSE_VARIABLE,
  HTTP_METHODS,
  MAX_HTTP_HEADERS,
  hasHttpBody,
  headerNameProblem,
  parseHttpRequest,
  rawHttpHeaders,
  type HttpHeader,
  type HttpMethod,
} from "@/features/workflows/lib/http-request";
import { VariableTextarea, type PickerVariable } from "./variable-textarea";

type NodeData = Record<string, unknown>;

const BLOCK_VARIABLES: PickerVariable[] = [
  { token: "{{lead_id}}", label: "Id do lead" },
  { token: AI_SUMMARY_PLACEHOLDER, label: "Resumo da IA (2★)" },
];

const BODY_PLACEHOLDER = '{\n  "nome": "{{nome}}",\n  "telefone": "{{phone}}",\n  "resumo": "{{resumo_ia}}"\n}';

export function HttpRequestForm({ data, onChange }: { data: NodeData; onChange: (data: NodeData) => void }) {
  const config = parseHttpRequest(data);
  // Linhas em branco ficam no editor até clicar no X; o envio ignora.
  const headers = rawHttpHeaders(data);
  const endpoint = typeof data.endpoint === "string" ? data.endpoint : "";
  const body = typeof data.body === "string" ? data.body : "";
  const variableName = typeof data.variableName === "string" ? data.variableName : "";
  const setHeaders = (nextHeaders: HttpHeader[]) => onChange({ ...data, headers: nextHeaders });

  return (
    <div className="space-y-5" data-guide={GUIDE_ANCHORS.flowAstroHttpRequest.id}>
      <div className="grid grid-cols-[110px_1fr] gap-2">
        <div className="space-y-1.5">
          <Label>Método</Label>
          <Select value={config.method} onValueChange={(method) => onChange({ ...data, method: method as HttpMethod })}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {HTTP_METHODS.map((method) => (
                <SelectItem key={method} value={method}>
                  {method}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>URL</Label>
          <Input value={endpoint} placeholder="https://n8n.suaempresa.com/webhook/..." onChange={(event) => onChange({ ...data, endpoint: event.target.value })} />
        </div>
      </div>
      {endpoint.trim() && !/^https?:\/\//i.test(endpoint.trim()) && <p className="text-xs text-destructive">A URL começa com https:// ou http://.</p>}

      <div className="space-y-2">
        <Label>Cabeçalhos</Label>
        {headers.map((header, index) => {
          const problem = headerNameProblem(header.key);
          return (
            <div key={index} className="space-y-1">
              <div className="flex items-center gap-2">
                <Input
                  value={header.key}
                  placeholder="Authorization"
                  onChange={(event) => setHeaders(headers.map((item, itemIndex) => (itemIndex === index ? { ...item, key: event.target.value } : item)))}
                />
                <Input
                  value={header.value}
                  placeholder="Bearer seu-token"
                  onChange={(event) => setHeaders(headers.map((item, itemIndex) => (itemIndex === index ? { ...item, value: event.target.value } : item)))}
                />
                <Button variant="ghost" size="icon" title="Tirar" onClick={() => setHeaders(headers.filter((_, itemIndex) => itemIndex !== index))}>
                  <XIcon className="size-4" />
                </Button>
              </div>
              {problem && <p className="text-[11px] text-destructive">{problem}.</p>}
            </div>
          );
        })}
        <Button
          variant="outline"
          size="sm"
          className="w-full border-dashed"
          disabled={headers.length >= MAX_HTTP_HEADERS}
          onClick={() => setHeaders([...headers, { key: "", value: "" }])}
        >
          Adicionar cabeçalho
        </Button>
        <p className="text-[11px] text-muted-foreground">Quem edita este fluxo vê os valores, inclusive tokens.</p>
      </div>

      {hasHttpBody(config.method) && (
        <div className="space-y-1.5">
          <Label>Corpo</Label>
          <VariableTextarea
            rows={7}
            value={body}
            onChange={(nextBody) => onChange({ ...data, body: nextBody })}
            placeholder={BODY_PLACEHOLDER}
            extraVariables={BLOCK_VARIABLES}
            className="font-mono text-xs"
          />
          <p className="text-[11px] text-muted-foreground">
            Em JSON, vai com Content-Type: application/json e as variáveis entram sem quebrar o JSON. O resumo da IA custa 2★ e só é
            cobrado quando sai.
          </p>
        </div>
      )}

      <div className="space-y-1.5">
        <Label>Guardar a resposta em</Label>
        <Input value={variableName} placeholder={DEFAULT_HTTP_RESPONSE_VARIABLE} onChange={(event) => onChange({ ...data, variableName: event.target.value })} />
        <p className="text-[11px] text-muted-foreground">
          Os blocos seguintes leem {`{{vars.${config.variableName}.data}}`} e {`{{vars.${config.variableName}.status}}`}.
        </p>
      </div>

      <p className="rounded-md bg-muted p-2 text-[11px] text-muted-foreground">
        Segue por &quot;Deu certo&quot; quando o sistema responde 2xx. Erro, endereço interno, status fora de 2xx ou 10 segundos sem resposta
        seguem por &quot;Falhou&quot;. O envio não é repetido.
      </p>
    </div>
  );
}
