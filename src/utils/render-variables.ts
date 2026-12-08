// Texto escrito pela empresa com `{{variavel}}` (avisos da agenda e da proposta, specs 0168 e 0175). Puro: tela e servidor.

/** Troca `{{variavel}}` pelo valor; variável desconhecida fica como está, para a empresa ver o erro no aviso. */
export function renderVariables(template: string, values: Readonly<Record<string, string>>): string {
  return template.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(values, key) ? values[key] : match,
  );
}
