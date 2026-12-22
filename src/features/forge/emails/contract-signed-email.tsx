// Cópia enviada a quem acabou de assinar um documento do Forge (spec 0189, RF-11).
import { Body, Button, Container, Head, Heading, Html, Preview, Section, Tailwind, Text } from "@react-email/components";

export interface ContractSignedEmailProps {
  signerName: string;
  organizationName: string;
  contractLabel: string;
  signedAtLabel: string;
  contentSha256: string;
  documentUrl: string;
}

export function ContractSignedEmail({
  signerName,
  organizationName,
  contractLabel,
  signedAtLabel,
  contentSha256,
  documentUrl,
}: ContractSignedEmailProps) {
  return (
    <Html>
      <Head />
      <Preview>{`Cópia do documento que você assinou com ${organizationName}`}</Preview>
      <Tailwind>
        <Body className="bg-gray-100 font-sans">
          <Container className="mx-auto my-8 max-w-[560px] rounded-lg bg-white p-8">
            <Heading className="m-0 text-xl font-semibold text-gray-900">Assinatura registrada</Heading>
            <Text className="text-sm text-gray-700">Olá, {signerName}.</Text>
            <Text className="text-sm text-gray-700">
              Você assinou o documento <strong>{contractLabel}</strong> de <strong>{organizationName}</strong> em{" "}
              {signedAtLabel}. Guarde este e-mail: ele é a sua cópia.
            </Text>
            <Section className="my-6 text-center">
              <Button href={documentUrl} className="rounded-md bg-[#7C3AED] px-5 py-3 text-sm font-semibold text-white">
                Ver o documento assinado
              </Button>
            </Section>
            <Text className="text-xs text-gray-500">
              Pela página do documento você também pode baixar o PDF.
            </Text>
            <Text className="break-all text-xs text-gray-500">
              Código do texto assinado (SHA-256): {contentSha256}
            </Text>
            <Text className="text-xs text-gray-500">
              Se você não reconhece esta assinatura, responda a {organizationName} o quanto antes.
            </Text>
          </Container>
        </Body>
      </Tailwind>
    </Html>
  );
}

export const reactContractSignedEmail = (props: ContractSignedEmailProps) => <ContractSignedEmail {...props} />;
