import { inngest } from "@/inngest/client";
import { todayInSaoPaulo } from "@/features/leads/lib/birthday";
import { dispatchBirthdaysOfOrganization, findBirthdayFlows } from "@/features/leads/server/detect-lead-birthdays";

// Spec 0163: 1 execução por dia para todas as empresas (~30/mês). Sem fluxo de aniversário ligado, sai no primeiro passo.
export const detectLeadBirthdays = inngest.createFunction(
  { id: "detect-lead-birthdays", retries: 1 },
  { cron: "TZ=America/Sao_Paulo 0 9 * * *" },
  async ({ step }) => {
    const organizations = await step.run("find-birthday-flows", findBirthdayFlows);
    if (organizations.length === 0) return { organizations: 0 };

    const todayIso = todayInSaoPaulo();
    const results = [];
    for (const organization of organizations) {
      results.push(
        await step.run(`dispatch-${organization.organizationId}`, () => dispatchBirthdaysOfOrganization(organization, todayIso)),
      );
    }
    return { organizations: organizations.length, results };
  },
);
