# Avisar a equipe (spec 0156): problemas vistos em produção

Anotados no teste da FCS Climatizadores em 2026-12-02, para corrigir num PR próprio.

## Bugs

1. **Template enviado com a janela de 24h aberta.** O aviso para João Gabriel (membro, telefone no cadastro) saiu como
   template, mesmo com ele dentro da janela do número oficial. `isFreeFormWindowOpenForPhone`
   (`tracking-chat/lib/providers/automated-outbound.ts`) só olhava **uma** conversa qualquer de lead do funil do
   número cujo telefone terminasse nos mesmos 8 dígitos. No teste, não havia lead com o telefone dele no funil (o
   lead anterior tinha sido apagado junto com as mensagens), então nada no banco provava a janela.
   - **Corrigido:** a janela agora é a última mensagem recebida daquele telefone em **qualquer** conversa do funil,
     com o telefone inteiro (com e sem o 9º dígito), em vez de uma conversa qualquer e dos 8 últimos dígitos.
   - **Continua:** se o banco não tem nenhuma mensagem do telefone (lead apagado), a janela conta como fechada e vai
     o template. A Meta não informa a janela; o sistema só sabe o que guardou.

2. **Template aceito pela Meta e não entregue, sem rastro.** O executor recebeu sucesso no envio do template
   `fcs_aviso_consultor` para 5586988923098, mas nada chegou. O status de falha que a Meta manda depois era
   descartado, porque o aviso não é gravado em conversa (D-6).
   - **Corrigido:** o webhook oficial registra em log (`message_failed`) toda recusa da Meta, com o motivo, e o bloco
     guarda o id de cada mensagem (`whatsAppMessageIds`) na execução para casar com o log. A causa da recusa deste
     teste não é mais recuperável.

3. **Execução com `errorMessage` velho.** A execução do teste terminou `SUCCESS` com
   `errorMessage: "Aguardando eventos [message-incoming] (timeout 30 min)"`, que é de uma espera que já tinha passado.
   - **Corrigido:** a nota é limpa quando a execução volta a rodar.

## Melhorias

4. **Resumo da IA some no template.** Fora da janela, o destinatário recebe só o template, sem o resumo. Avaliar
   enviar o aviso da equipe por um número QR da empresa (a FCS tem "Avisos Francisco") quando o número do fluxo for
   oficial.
5. **Linhas vazias no aviso.** Variável não respondida vira "Dúvida:" em branco. Pular a linha quando a variável estiver
   vazia, ou documentar.
6. **Sem histórico de execução no FlowAstro.** Para ver o resultado do bloco foi preciso chamar `workflow.getRun` pelo
   navegador. O editor deveria mostrar as últimas execuções e o retorno de cada bloco.
7. **`flowastro_list_numbers` grande demais.** Devolveu 228 mil caracteres (todas as empresas). Aceitar
   `organizationId` para filtrar.
8. **Membro sem telefone não fica isolado.** O público "Membros" reconhece pelo telefone do cadastro; o Francisco, sem
   telefone, cai no fluxo dos clientes. A tela do público deveria avisar isso ao escolher o membro.
