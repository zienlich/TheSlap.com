# TheSlap.com 2.0 — Plano de implementação

## Arquitetura técnica recomendada

Aplicação Web gerenciada, mobile-first, construída sobre o starter existente React + TypeScript + Vite no cliente, Express + tRPC no servidor, Drizzle ORM e MySQL compatível gerenciado. O cliente nunca acessará diretamente banco ou credenciais de armazenamento. Procedimentos tRPC aplicarão autenticação, autorização, validação Zod, limites de entrada e verificação de propriedade antes de ler ou alterar dados. Arquivos de mídia serão enviados por fluxo autorizado no servidor ao armazenamento durável gerenciado; o banco guardará chave, tipo, tamanho, autor e relação com a publicação.

A autenticação será própria porque o requisito explícito é cadastro e login por e-mail e senha. Senhas serão derivadas com `scrypt` e salt aleatório; sessões opacas de alta entropia serão armazenadas no banco como hash e entregues em cookie HttpOnly, Secure e com política compatível com o Preview HTTPS. Ações que alteram estado validarão origem e autorização. Suspensão revoga sessões. Recuperação usará token aleatório de uso único, com validade curta e hash no banco; o envio real do e-mail depende da configuração de um provedor de e-mail transacional, que ainda não foi fornecido. Até haver provedor, não será afirmado que um e-mail foi enviado nem será exposto token de recuperação.

## Tecnologias

- Cliente: React 19, TypeScript, Vite, Wouter, TanStack Query/tRPC e Tailwind CSS 4.
- Servidor: Node.js, Express, tRPC, Zod e `jose`/cookies quando adequado ao contrato de sessão; hashing de senha via `node:crypto` (`scrypt`).
- Persistência: MySQL gerenciado, Drizzle ORM e migrations versionadas.
- Mídia: armazenamento durável de objetos do Manus com endereços estáveis `/manus-storage/...`; validar autorização, tamanho e tipo no servidor, classificar localmente imagens e quadros amostrados de vídeo com NSFWJS/TensorFlow.js antes de emitir upload autorizado e recusar conteúdo pornográfico. A inferência acontece no servidor sem enviar mídia a API de moderação externa; falhas de inferência/decodificação bloqueiam o upload.
- Testes e validação: `pnpm check`, `pnpm test`, migration/build e testes focados das rotas e funções de domínio.

## Estrutura de dados

- `users`: identidade, e-mail exclusivo, nome de usuário exclusivo, nome público, biografia, chave da foto, hash de senha e salt, papel (`user`/`admin`), estado (`active`/`suspended`) e datas.
- `sessions`: hash do token de sessão, usuário, expiração, criação e revogação.
- `password_reset_tokens`: hash do token de recuperação, usuário, expiração, consumo e criação.
- `posts`: autor, texto, estado de moderação e datas.
- `post_media`: publicação, chave do objeto, tipo MIME, tipo de mídia, tamanho e posição.
- `likes`: usuário e publicação, com unicidade por par.
- `comments`: publicação, autor, conteúdo, moderação/remoção e datas.
- `follows`: seguidor e seguido, com unicidade por par e proibição de auto-seguimento.
- `notifications`: destinatário, ator, tipo de evento, publicação/comentário associados, leitura e data.
- `shares`: usuário e publicação compartilhada, com registro persistente.
- `moderation_reports`/`moderation_actions`: denúncias e trilha administrativa; operações administrativas terão verificação de papel no servidor.

Índices cobrirão e-mail, nome de usuário, datas de feed, relações e lookups por proprietário. Mídia binária nunca será armazenada em Git nem como blob em tabelas relacionais. Exclusão lógica/revogação será usada quando necessária à auditoria; não será prometida remoção física de objetos quando a API de runtime não oferece essa operação.

## Planejamento das funcionalidades

1. **Fundação e identidade:** substituir a tela de exemplo por experiência original e responsiva; criar schema/migrations e base de testes; identidade visual inspirada na composição da referência enviada, sem logotipo, personagem, captura ou mídia protegida.
2. **Conta e perfil:** cadastro, login, logout, sessões persistentes seguras, nome de usuário exclusivo, biografia, foto e página pública individual; fluxo de recuperação implementado no servidor e habilitado para envio quando um provedor transacional for configurado.
3. **Feed e interações:** publicações de texto e mídia, feed persistido, curtidas, comentários, compartilhamentos e seguir/deixar de seguir.
4. **Mídia e notificações:** uploads autorizados de imagem/vídeo com limites e validação; notificações persistidas para interações relevantes.
5. **Administração e robustez:** usuários, suspensão, remoção/moderação de publicações e comentários, estatísticas, proteção contra abuso e revisão integrada. A administração também poderá banir/desbanir contas, conceder/remover selo verificado e ajustar relações de seguidores e a contagem exibida de curtidas por operações protegidas no servidor. Contagens simuladas são persistidas separadamente das interações reais, não criam contas/curtidas nem notificações de autoria falsa, e podem ser limpas para retornar à contagem real.

### Extensão de feed e aparência

O Mural lista somente publicações com mídia de imagem; a rota `/videos` lista somente publicações com mídia de vídeo. Ambas reutilizam curtidas, comentários e autoria do feed. Texto pode acompanhar a mídia como legenda, mas uma publicação sem imagem ou vídeo não é aceita. Os comentários incluem a URL pública do avatar do autor. O tema é uma preferência global persistida no navegador: padrão atual ou preto com azul e laranja, aplicado em todas as páginas sem substituir a identidade visual existente.

A estimativa é de seis etapas de produto (fundação; conta/perfil; feed; interações; mídia/notificações; administração/revisão), sem prazo de calendário fixo, pois configuração do provedor de e-mail, limites de mídia e decisões de publicação podem alterar o esforço. Mensagens privadas ficam para uma etapa posterior, conforme solicitado.

## Estrutura do projeto

- `client/src/pages/`: páginas de feed, entrada/cadastro, perfil, recuperação e administração.
- `client/src/components/`: navegação, cartões, formulários, estados de carregamento e elementos visuais reutilizáveis.
- `client/src/lib/`: cliente tRPC, validações e utilitários do navegador.
- `server/_core/`: inicialização Express, contexto, autenticação/sessão e middlewares.
- `server/routers/` (ou módulos de domínio): procedimentos tRPC e regras de autorização para contas, perfis, feed, relações, notificações e moderação.
- `server/db.ts`: acesso e consultas Drizzle.
- `drizzle/schema.ts` e `drizzle/`: tabelas, relações, índices e migrations.
- `shared/`: tipos e validações compartilhadas.
- `public/manus-routes.json`: manifesto das rotas navegáveis, mantido sincronizado com o cliente.
- `plan.md` e `TODO.md`: plano aprovado e critérios rastreáveis.

## Direção visual escolhida

Três alternativas consideradas: painel de colagem com cadernos coloridos (0,06); portal noturno de estúdio com cartões de neon (0,04); mural editorial pastel com adesivos (0,03). Escolha: portal nostálgico de estúdio, alinhado à captura de referência fornecida.

- **Movimento de design:** portal web de entretenimento do início dos anos 2010, reinterpretado com acabamento contemporâneo e marca independente.
- **Princípios centrais:** navegação imediata; módulos compactos e expressivos; contraste alto e leitura acessível; controles reais e estados claros em cada interação.
- **Filosofia de cor:** azul-noite e índigo criam moldura de palco; laranja vivo marca navegação e ação; creme/branco mantêm leitura; amarelo-lima e violeta entram como acentos festivos. Cor de marca própria: laranja manga `#FF7A36`.
- **Paradigma de layout:** cabeçalho horizontal compacto e faixa de navegação; em desktop, colunas assimétricas de widgets em torno do feed; em celular, uma coluna e navegação acessível no topo/rodapé, sem reduzir o conteúdo a uma miniatura de desktop.
- **Elementos assinatura:** bordas brancas espessas com sombra azul; plaquinhas de seção em amarelo; pequenos raios, estrelas e recortes geométricos desenhados em CSS/SVG original.
- **Filosofia de interação:** ações têm resposta imediata, texto de confirmação e estados vazios úteis; botões e alvos de toque grandes no celular; nenhuma interação decorativa fingirá persistência.
- **Animação:** microtransições curtas (120–180 ms) em foco, curtida e abertura de painéis; respeitar `prefers-reduced-motion`; sem movimento contínuo que prejudique leitura.
- **Tipografia:** sistema local sans-serif legível para corpo, com títulos em sans-serif pesada condensada quando disponível; hierarquia forte entre nome de seção, título de cartão e metadados. Não depender de fonte externa para renderizar.
- **Essência da marca:** um mural social de fã/criador para compartilhar o que está acontecendo agora, com a energia dos portais da década de 2010 e produto próprio. Personalidade: brincalhona, elétrica, acolhedora.
- **Voz:** títulos curtos e conversacionais; CTAs específicos e sem jargão. Exemplos: “O que tá rolando por aí?” e “Solta sua novidade”.
- **Wordmark e símbolo:** lettering original “TheSlap 2.0” acompanhado por uma estrela/raio abstrato em moldura circular; não reproduzir o logotipo mostrado na captura.
- **Cor de marca:** laranja manga `#FF7A36`, combinado com índigo profundo `#20295B`.

## Limites materiais

O starter já ativou servidor e banco gerenciado. O banco de desenvolvimento e o de publicação são o mesmo recurso; migrations e escritas de validação afetam dados compartilhados. Cadastro com senha substitui deliberadamente o login padrão OAuth por requisito explícito. Recuperação de senha por e-mail real requer provedor de envio e credencial configurados; esse requisito ficará identificado como pendente até integração. O usuário autorizou validação e publicação automática, que permanece habilitada; alterações devem passar pelas verificações e ser enviadas a `main` para acionar o fluxo.

## Extensão solicitada — menções, collabs e avisos (2026-12-01)

Menções `@username` são reconhecidas nos textos já armazenados e renderizadas como links azuis para perfis; a mesma renderização é compartilhada por posts, comentários, posts em perfis e mensagens de aprovação/recusa do programa de criadores. Collabs usam uma tabela própria com estados `pending`, `accepted` e `rejected`, convite persistido e notificação. A aceitação publica a mesma publicação (sem cópia) nos dois perfis, mantendo autoria e crédito da collab; recusar não a exibe no perfil do convidado. Avisos marcam as notificações não lidas como lidas ao abrir a página e removem a ação manual. O estado pendente de collab é independente do estado de leitura, para preservar os controles de aceitar/recusar.
