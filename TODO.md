# TODO — TheSlap.com 2.0

## Identidade visual e responsividade
- [ ] Criar design inspirado nas redes sociais de 2010.
- [ ] Interface colorida, divertida e minimalista.
- [ ] Elementos visuais nostálgicos.
- [ ] Layout responsivo para celulares, tablets e computadores.
- [ ] Identidade visual própria, sem utilizar logotipos ou materiais protegidos da Nickelodeon.
- [x] Exibir o botão de seleção de tema apenas quando houver uma conta autenticada; no tema escuro, os campos de texto das telas de autenticação usam fundo branco/alaranjado e texto preto.

## Conta, autenticação e perfil
- [ ] Cadastro com e-mail e senha.
- [ ] Login e logout.
- [ ] Recuperação de senha.
- [ ] Foto de perfil.
- [ ] Nome de usuário exclusivo.
- [ ] Biografia personalizada.
- [ ] Página individual de cada usuário.
- [ ] Sessão segura, senha armazenada com derivação criptográfica e controles de autorização no servidor.
- [ ] Recuperação enviará mensagem real apenas depois de configurar provedor transacional; não simular envio nem revelar token.

## Feed social
- [ ] Publicações de texto.
- [ ] Publicações com imagens.
- [ ] Publicações com vídeos.
- [ ] Curtidas.
- [ ] Comentários.
- [ ] Compartilhamento.
- [ ] Feed atualizado dinamicamente.
- [x] O selo de verificação e as contagens públicas de seguidores/seguindo se atualizam sem recarregar manualmente: o perfil consulta estado leve a cada 5 segundos; o mural consulta selos dos autores visíveis a cada 5 segundos; focar novamente a aba solicita estado novo.
- [x] A barra principal do mural exibe somente “Mural | Programa de criadores | Chat”. O Programa de Criadores TheSlap informa Instagram, TikTok e YouTube; exige 5 mil seguidores ou mais, 10 mil visualizações ou mais, engajamento alto, seguir o TheSlap no Instagram, fazer parte do servidor do Discord e creditar o desenvolvedor (Unknown) nos conteúdos; e oferece selo verificado, suporte extra, atendimento mais rápido e divulgação. O conteúdo só aparece após login; sem sessão, a página oferece apenas entrada na conta, sem botão de cadastro.
- [ ] As publicações e interações persistem após atualizar a página.

## Interações
- [ ] Seguir usuários.
- [x] Procurar contas ativas por nome ou nome de usuário e abrir o perfil encontrado; resultados não expõem e-mail nem contas suspensas.
- [x] A aba “Buscar” no menu inferior abre a página independente de pesquisa; a busca por pessoas não aparece no feed/mural.
- [x] Usuários autenticados recebem sugestões de amizade na página de notificações, priorizadas por conexões em comum e sem sugerir a própria conta ou contas já seguidas; avisos mostram a foto de perfil e oferecem “Seguir de volta” quando a relação ainda não existe.
- [x] Os dez perfis automatizados de demonstração têm avatares ilustrados e identificação visível “BOT” em perfil, mural, comentários, busca, sugestões, avisos, chat e painel admin; publicam amostras e comentam somente entre bots, sem criar curtidas, seguidores, mensagens privadas ou notificações artificiais.
- [x] As confirmações toast de sucesso após ações manuais não aparecem; mensagens de erro continuam disponíveis.
- [ ] Sistema de notificações.
- [ ] Comentários em publicações.
- [ ] Perfil público.
- [ ] Mensagens privadas ficam para uma etapa posterior.
- [x] Na área Chat, todas as contas ativas seguidas pela pessoa autenticada que ainda não têm conversa aparecem em “Pessoas que você segue” como atalhos para iniciar uma conversa; perfis com conversa existente aparecem somente em “Conversas”, sem duplicação, e a listagem não é limitada aos 20 primeiros perfis.

## Administração e moderação
- [x] Admin pode criar/completar os dez perfis de demonstração identificados como bots; a operação é idempotente, não sobrescreve contas humanas com nomes coincidentes e não concede papel administrativo aos bots.
- [ ] Gerenciar usuários.
- [ ] Excluir publicações inadequadas.
- [ ] Moderar comentários.
- [ ] Suspender contas.
- [ ] Visualizar estatísticas da plataforma.
- [ ] Verificar papel administrativo em todas as operações administrativas no servidor.

## Persistência, arquivos e segurança
- [ ] Criar uma aplicação web real, não apenas um protótipo visual.
- [ ] Implementar banco de dados.
- [ ] Implementar autenticação segura.
- [ ] Implementar armazenamento de imagens e vídeos.
- [ ] Garantir que as informações permaneçam salvas após atualizar a página.
- [ ] Desenvolver uma interface mobile-first.
- [ ] Implementar validações e proteção contra abusos.
- [ ] Validar tipo/tamanho de arquivos e autorização antes do envio; manter metadados e chaves no banco.
- [x] Todo upload de imagem ou vídeo (avatar, publicação e mensagem) é classificado no servidor por modelo open-source executado localmente; imagens estáticas e quadros de GIF/WebP/APNG animados são analisados, e vídeos de até 10 minutos têm até 48 quadros distribuídos amostrados; bloqueia Porn/Hentai a partir de 0,30 e Sexy (incluindo nudez/sugestividade) a partir de 0,40 antes do armazenamento e da publicação; falha do classificador/decodificador bloqueia o envio; nenhum controle de moderação é exibido na interface e o conteúdo enviado não é transmitido a serviço externo de classificação. A classificação probabilística e a amostragem não garantem detectar todo conteúdo explícito.

## Entrega e expansão
- [ ] Desenvolver o projeto progressivamente, testando cada funcionalidade antes de avançar.
- [ ] Possibilitar expansão e publicação na internet; publicação é separada e exige solicitação explícita.


## Gestão administrativa de contas e moderação
- [ ] Somente contas com papel `admin`, autenticadas e com proteção CSRF válida, podem banir/desbanir contas, conceder/remover verificação e moderar conteúdo de outras pessoas.
- [ ] Banir uma conta revoga suas sessões ativas; desbanir permite novo login, sem restaurar sessões revogadas.
- [ ] O selo verificado persiste no perfil, aparece publicamente no mural e no perfil, e pode ser removido pelo admin.
- [ ] Cada usuário autenticado pode remover apenas suas próprias publicações; o admin pode remover qualquer publicação.
- [ ] O admin pode definir a contagem pública de seguidores por conta usando um número com ponto como separador de milhares (ex.: `12.345`) ou sufixos `K`/`M` (ex.: `12K` = 12.000; `1,5M` = 1.500.000); o valor abreviado é convertido em uma contagem inteira precisa e exibido no perfil, sem criar contas nem relações de seguir. Ao limpar o ajuste, a contagem pública volta ao total calculado pelas relações reais. A definição e o controle ficam disponíveis apenas no painel administrativo.
- [x] Somente admin pode definir, pela área administrativa, a contagem exibida de curtidas de uma publicação usando contagem numérica ou sufixos `K`/`M`; a contagem simulada fica separada das curtidas reais e não cria interações ou notificações. A alteração aparece no mural público e pode ser limpa para voltar ao total real de curtidas.
- [ ] A conta inicial de administrador deve ser promovida apenas após o usuário identificar a própria conta e por fluxo seguro; não inventar senha ou credenciais.
- [ ] Um admin autenticado pode localizar uma conta existente por nome, usuário ou e-mail, selecionar uma conta ativa e confirmar a concessão do papel `admin`; o servidor valida o papel do solicitante e não permite promover contas suspensas ou promover uma conta que já seja admin. O admin também pode remover o papel `admin` de outra conta com confirmação; o servidor impede auto-remoção e protege o acesso administrativo do desenvolvedor identificado pelo e-mail `zienlichpessoal@gmail.com` e pela identidade de proprietário configurada.
- [x] No painel administrativo, admin pode excluir permanentemente outra conta pela lista de contas após confirmação explícita; a operação transacional remove os registros relacionais associados e invalida o acesso, não permite excluir a própria conta nem a conta protegida do desenvolvedor. A conta shadowcorporacao@gmail.com só pode ser excluída, verificada/desverificada ou banida/desbanida pelo admin zienlichpessoal@gmail.com; servidor valida essa regra e o painel desabilita as ações para outros admins. Informar que mídias podem exigir remoção separada do armazenamento.


## Mensagens privadas
- [ ] Contas autenticadas podem iniciar conversa privada com outra conta ativa buscando pelo nome ou usuário.
- [ ] Somente remetente e destinatário podem consultar o histórico; mensagens de texto são persistidas e limitadas a 2.000 caracteres, com proteção contra excesso de envio.
- [ ] O chat mostra lista de conversas, mensagens não lidas e histórico recente; atualização periódica mantém conversas sincronizadas.
- [x] No chat, grupos já existentes continuam acessíveis junto das conversas, com histórico persistido e mensagens de texto de até 2.000 caracteres; somente integrantes podem consultar ou enviar mensagens; a criação de novos grupos foi removida a pedido do usuário; as DMs existentes continuam disponíveis.
- [x] A presença online é atualizada por heartbeat autenticado enquanto o usuário usa o site, expira após um curto período sem atividade e aparece como bolinha verde na lista do chat e como “online” junto ao nome na conversa; clicar no nome do interlocutor na conversa abre o perfil público dessa pessoa.
- [x] A viabilidade de transmissão ao vivo foi avaliada: o projeto não possui sinalização, transporte ou relay de mídia ao vivo; não foi simulada uma live nem contratado serviço externo pago, pois P2P sem TURN não oferece conectividade confiável para o público geral.
- [x] Na lista de conversas privadas, pressionar uma conversa por 3 segundos revela uma lixeira; ao tocar nela, a conversa e o histórico anterior desaparecem somente para a pessoa que solicitou a exclusão, sem apagar os dados do outro participante; mensagens novas posteriores voltam a aparecer na conversa.


## Mural, vídeos e tema
- [x] Os comentários exibem a foto de perfil do autor quando disponível, usando as iniciais como alternativa quando não há avatar.
- [x] A navegação principal e o dock mobile incluem Vídeos. O Mural lista publicações de texto e publicações com imagem; a área Vídeos lista somente publicações com vídeo, mantendo autoria, curtidas e comentários. Usuários autenticados escrevem diretamente no composer e podem anexar uma foto ou vídeo opcionalmente no mesmo fluxo; publicações vazias não são aceitas. O dock continua oculto nas rotas `/messages`.
- [x] Há uma escolha global entre o tema padrão atual e “Preto, azul e laranja”; a preferência é persistida no navegador e aplicada às páginas do site.

## Preparação para lançamento público (auditoria 2026-12-01)
- [ ] Páginas públicas e acessíveis de Termos de Uso e Privacidade descrevem os dados e funcionalidades realmente existentes, sem alegar garantias legais/técnicas não verificadas.
- [ ] Pessoas autenticadas podem denunciar publicação, comentário ou conta; o servidor valida alvo e impede auto-denúncias inválidas; denúncias ficam acessíveis somente a administradores para triagem.
- [ ] A tela de recuperação explica claramente que redefinição por e-mail ainda não está disponível; nenhuma mensagem deve sugerir que um e-mail foi enviado sem integração transacional.
- [ ] Auditoria de lançamento: executar verificações automatizadas existentes e revisar rotas públicas, autorização administrativa e validações sem alterar dados de produção.
- [ ] Bloqueador externo: recuperação real exige configuração de provedor de e-mail transacional e credenciais autorizadas; não usar integração paga sem autorização expressa.

## Segurança da conta — alteração solicitada em 2026-12-01
- [x] Pessoa autenticada pode alterar a senha informando senha atual e nova senha; o formulário exige confirmação idêntica, e o servidor valida a senha atual, mínimo de 10 caracteres e diferença da senha anterior.
- [x] Pessoa autenticada pode encerrar todas as outras sessões, mantendo o dispositivo atual conectado; sessões são próprias, revogadas no servidor e visíveis com horários, sem inventar identificação de dispositivo.
- [ ] Todas as contas cadastradas com e-mail podem solicitar um código de recuperação de 8 dígitos, inclusive contas que ainda não têm senha local; o código é enviado ao e-mail cadastrado, expira em 15 minutos, é armazenado apenas como hash, só pode ser usado uma vez, solicitações e tentativas são limitadas, redefinição revoga sessões e o formulário exige confirmação da senha nova. O fluxo está implementado, mas depende de uma senha de app Gmail válida: a autenticação SMTP retornou erro 535 e precisa ser validada antes de considerar o envio operacional. Sem provedor pago.
- [x] Em “Sua conta”, permitir desativar a própria conta e excluir a própria conta com reentrada da senha atual validada pelo servidor; exigir confirmação explícita, encerrar sessões, permitir reativação ao entrar novamente após desativar e remover os dados relacionais vinculados ao excluir. Informar com clareza que arquivos de mídia podem exigir remoção física adicional pelo suporte. “Senha e segurança” permanece destinada à alteração de senha e gerenciamento de sessões.

## Configurações da conta — pedido de 2026-12-01
- [ ] Disponibilizar engrenagem no perfil do próprio usuário e centralizar ali segurança, dados da conta, privacidade, programa de criadores, informações de login, termos/privacidade e versão 1.0.5.
- [ ] Não expor senha; informar claramente quais dados pessoais são armazenados e quais não são coletados.
- [ ] Não inventar localização, histórico de punições ou metadados de aparelho ausentes; pedidos de desativação/exclusão/memorial precisam de processo seguro e confirmação explícita.
- [x] Perfil autenticado oferece acesso à engrenagem de Configurações; nela ficam troca de senha, sessões/dispositivos, informações públicas/privadas, formulário de inscrição de criadores, links legais e versão 1.0.5.
- [ ] Histórico geográfico, identificação detalhada dos dispositivos, punições, telefone/idade e ações de exclusão/desativação/memorial ainda não existem como dados/fluxos nativos; não exibir valores inventados nem realizar exclusão sem processo seguro.
- [x] A central de Configurações apresenta uma lista profissional de categorias; cada categoria abre uma rota/tela própria com título e retorno ao índice, com layout móvel dedicado e sem o dock do mural. A categoria “Sua conta” reúne desativação e exclusão com confirmação pela senha atual; “Senha e segurança” trata de senha e sessões.
- [x] Inscrição do Programa de Criadores é salva diretamente no banco; somente administradores autenticados podem listá-la e revisar/atualizar seu estado. O painel oferece botão “Revisar formulário” e a área mostra os formulários recebidos.


## Menções, collabs e avisos — solicitação de 2026-12-01
- [x] Verificar se havia sistema de menções; não havia renderização de links. `@username` agora vira link azul para o perfil em textos do mural, comentários, posts dos perfis e avisos de aprovação ou recusa do Programa de Criadores.
- [x] Ao criar uma publicação, permitir convite opcional de uma conta ativa pelo nome de usuário; emitir aviso com ações para aceitar ou recusar. A pessoa não pode convidar a si mesma nem usuários inexistentes/inativos.
- [x] Se o convite for aceito, mostrar a mesma publicação (sem duplicar o post) nos perfis do autor e do colaborador; se for recusado, não exibir no perfil do convidado. Manter autoria original e crédito da collab.
- [x] Ao abrir Avisos, marcar automaticamente as notificações não lidas como visualizadas e atualizar a contagem; remover o botão/controle manual de marcar como visualizado. O estado pendente do convite de collab permanece separado do estado de leitura para que Aceitar/Recusar continue disponível.
