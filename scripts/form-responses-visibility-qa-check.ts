// Conferência das regras puras das specs 0198 (quem vê as fichas) e 0199 (funcionalidades do NERP).
// Rodar: ./node_modules/.bin/tsx scripts/form-responses-visibility-qa-check.ts
import { canManageResponsesVisibility, canViewAllFormResponses } from "../src/features/form/lib/responses-visibility";
import { readEnabledNerpFeatures, withNerpFeatureDependencies, nerpFeatureForPath } from "../src/features/nerp/lib/features";

let failures = 0;
function check(name: string, isOk: boolean) {
  console.log(`${isOk ? "✔" : "✘"} ${name}`);
  if (!isOk) failures++;
}

const creator = "user-creator";
const member = { userId: "user-member", memberRole: "member" };
const admin = { userId: "user-admin", memberRole: "admin" };
const owner = { userId: "user-owner", memberRole: "owner" };

const orgRule = { visibility: "ORG_MEMBERS" as const, viewerUserIds: [], formCreatorId: creator };
const adminsRule = { visibility: "ADMINS" as const, viewerUserIds: [], formCreatorId: creator };
const selectedRule = { visibility: "SELECTED" as const, viewerUserIds: ["user-member"], formCreatorId: creator };

check("0198 CA-2: todos da empresa = qualquer membro vê tudo", canViewAllFormResponses(orgRule, member));
check("0198 CA-3: só administradores barra o membro", !canViewAllFormResponses(adminsRule, member));
check("0198 CA-3: só administradores deixa o admin ver", canViewAllFormResponses(adminsRule, admin));
check("0198 CA-3: só administradores deixa o dono ver", canViewAllFormResponses(adminsRule, owner));
check("0198 CA-3: só administradores deixa o Moderador ver", canViewAllFormResponses(adminsRule, { userId: "user-moderador", memberRole: "moderador" }));
check("0198 CA-4: pessoa escolhida vê", canViewAllFormResponses(selectedRule, member));
check("0198 CA-4: pessoa não escolhida não vê", !canViewAllFormResponses(selectedRule, { userId: "user-other", memberRole: "member" }));
check("0198 RF-4: quem criou o formulário sempre vê", canViewAllFormResponses(adminsRule, { userId: creator, memberRole: "member" }));
check("0198 CA-8: membro não muda a regra", !canManageResponsesVisibility(creator, member));
check("0198 CA-8: quem criou muda a regra", canManageResponsesVisibility(creator, { userId: creator, memberRole: "member" }));
check("0198 CA-8: admin muda a regra", canManageResponsesVisibility(creator, admin));

const allKeys = ["products", "stocks", "customers", "sales", "catalog", "ranking", "dashboard"];
check("0199 CA-5: sem escolha salva = tudo ligado", JSON.stringify(readEnabledNerpFeatures(undefined)) === JSON.stringify(allKeys));
check("0199 CB-2: lista vazia = tudo ligado", readEnabledNerpFeatures([]).length === allKeys.length);
check("0199 CA-2: estoque liga produtos junto", JSON.stringify(withNerpFeatureDependencies(["stocks"])) === JSON.stringify(["products", "stocks"]));
check("0199 CB-5: valor desconhecido é ignorado", JSON.stringify(readEnabledNerpFeatures(["ranking", "foo"])) === JSON.stringify(["ranking"]));
check("0199 CA-4: /nerp/categories pertence a produtos", nerpFeatureForPath("/nerp/categories") === "products");
check("0199 CA-4: /nerp/org não tem funcionalidade (sempre aparece)", nerpFeatureForPath("/nerp/org") === null);

console.log(failures ? `\n${failures} falharam` : "\nTudo certo");
process.exit(failures ? 1 : 0);
