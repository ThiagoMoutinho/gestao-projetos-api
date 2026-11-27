/**
 * Catálogo oficial de papéis do Sistema de Gestão de Projetos (IGEPPS).
 *
 * Há duas camadas:
 * - Perfil global (`UserRole`): vínculo institucional com a plataforma.
 * - Papel no projeto (`ProjectMemberRole`): vínculo com um projeto específico.
 *
 * ADMIN não herda automaticamente GESTOR/RT em cada projeto. GESTOR de projeto não herda
 * poderes de PMO. PATROCINADOR e OBSERVADOR são consulta. FORNECEDOR não homologa nem aprova
 * a própria entrega. RESPONSAVEL_TECNICO contribui tecnicamente sem gestão automática.
 */

/** Perfis globais (tabela `user.role`). */
export const GLOBAL_ROLES = ["ADMIN", "PMO", "COORDENADOR", "GESTOR", "FORNECEDOR", "COLABORADOR"] as const;
export type GlobalRoleName = (typeof GLOBAL_ROLES)[number];

/** Papéis de vínculo ao projeto (enum `project_member_role`). */
export const PROJECT_ROLES = [
  "DONO_PROJETO",
  "GESTOR",
  "PATROCINADOR",
  "PO",
  "DESENVOLVEDOR",
  "RESPONSAVEL_TECNICO",
  "FORNECEDOR",
  "OBSERVADOR",
] as const;
export type ProjectRoleName = (typeof PROJECT_ROLES)[number];

export type RoleResponsibility = {
  id: string;
  layer: "global" | "project";
  label: string;
  responsibility: string;
  may: string[];
  mayNot: string[];
};

/** Responsabilidades institucionais oficiais (governança). */
export const ROLE_RESPONSIBILITIES: readonly RoleResponsibility[] = [
  {
    id: "ADMIN",
    layer: "global",
    label: "Administrador",
    responsibility: "Administração técnica e operacional da plataforma.",
    may: [
      "Gerenciar usuários e configurações globais",
      "Administrar parâmetros e estruturas de acesso",
      "Consultar informações administrativas",
      "Criar projetos e apoiar governança quando autorizado nas regras de cada operação",
    ],
    mayNot: [
      "Receber automaticamente atribuição de gestor ou responsável técnico de cada projeto",
      "Homologar marcos apenas por ser administrador",
    ],
  },
  {
    id: "PMO",
    layer: "global",
    label: "PMO",
    responsibility: "Governança, monitoramento e controle do portfólio de projetos.",
    may: [
      "Formalizar abertura e estruturar projetos",
      "Monitorar prazos, reprogramações, homologações e encerramentos",
      "Validar resumo executivo e informações institucionais conforme regras",
      "Emitir cobranças e manter rastreabilidade",
    ],
    mayNot: [
      "Substituir o fornecedor na execução",
      "Substituir o gestor na tomada de decisões gerenciais do dia a dia",
    ],
  },
  {
    id: "COORDENADOR",
    layer: "global",
    label: "Coordenador",
    responsibility: "Supervisão institucional e estratégica da carteira.",
    may: [
      "Visualizar o portfólio completo e indicadores",
      "Acompanhar projetos críticos, pendências e escalonamentos",
      "Homologar e deliberar nas situações de sua alçada",
    ],
    mayNot: [
      "Confundir coordenação com execução operacional do projeto",
      "Reprogramar prazos sem ser a gestão do projeto (regra vigente)",
    ],
  },
  {
    id: "GESTOR",
    layer: "global",
    label: "Gestor (perfil)",
    responsibility: "Perfil institucional; a condução gerencial efetiva exige vínculo DONO_PROJETO/GESTOR no projeto.",
    may: ["Acessar projetos em que for dono ou gestor vinculado"],
    mayNot: ["Gerir projetos sem vínculo de gestão", "Assumir automaticamente poderes de PMO ou RT"],
  },
  {
    id: "FORNECEDOR",
    layer: "global",
    label: "Fornecedor (perfil)",
    responsibility: "Execução do escopo contratado nos projetos vinculados.",
    may: ["Atualizar execução, evidências e entregas nos projetos autorizados"],
    mayNot: [
      "Aprovar as próprias entregas",
      "Homologar em nome do IGEPPS",
      "Acessar projetos de outros fornecedores sem vínculo",
      "Gerenciar equipe ou estrutura do projeto",
    ],
  },
  {
    id: "COLABORADOR",
    layer: "global",
    label: "Colaborador (perfil)",
    responsibility: "Participação operacional conforme vínculo no projeto.",
    may: ["Consultar e executar o que o vínculo no projeto autorizar"],
    mayNot: ["Poderes automáticos de gestão do projeto"],
  },
  {
    id: "DONO_PROJETO",
    layer: "project",
    label: "Dono do projeto",
    responsibility: "Titularidade e gestão do projeto no sistema.",
    may: ["Gerir equipe, estrutura, reprogramação e encerramento conforme regras"],
    mayNot: ["Transferir titularidade sem permissão de transferência"],
  },
  {
    id: "GESTOR_PROJETO",
    layer: "project",
    label: "Gestor do projeto",
    responsibility: "Condução gerencial do projeto pelo IGEPPS.",
    may: [
      "Acompanhar andamento, planejamento e entregas",
      "Gerir equipe e estrutura quando autorizado",
      "Reprogramar e homologar conforme alçada/designação",
    ],
    mayNot: ["Assumir automaticamente a responsabilidade técnica ou a governança do PMO"],
  },
  {
    id: "PATROCINADOR",
    layer: "project",
    label: "Patrocinador",
    responsibility: "Apoio institucional e direcionamento estratégico.",
    may: ["Consultar informações, cronograma, riscos, entregas e indicadores do projeto"],
    mayNot: ["Executar operações de gestão, edição, aprovação ou homologação"],
  },
  {
    id: "RESPONSAVEL_TECNICO",
    layer: "project",
    label: "Responsável técnico",
    responsibility: "Representação técnica da área interna responsável pelo projeto.",
    may: [
      "Avaliar requisitos e entregas tecnicamente",
      "Criar itens da EAP e registrar evidências",
      "Apoiar homologação técnica quando designado",
    ],
    mayNot: ["Receber automaticamente autoridade administrativa ou de gestão do projeto"],
  },
  {
    id: "FORNECEDOR_PROJETO",
    layer: "project",
    label: "Fornecedor (no projeto)",
    responsibility: "Execução do escopo no projeto vinculado.",
    may: ["Atualizar tarefas, evidências, entregas e documentação autorizada"],
    mayNot: ["Homologar, gerir equipe, reprogramar unilateralmente ou aprovar a própria entrega"],
  },
  {
    id: "OBSERVADOR",
    layer: "project",
    label: "Observador",
    responsibility: "Acompanhamento sem interferência operacional.",
    may: ["Consultar informações autorizadas do projeto"],
    mayNot: ["Editar, aprovar, homologar ou executar gestão"],
  },
  {
    id: "PO",
    layer: "project",
    label: "PO",
    responsibility: "Apoio de produto na execução do projeto.",
    may: ["Criar itens da EAP, registrar evidências e contribuir com entregas"],
    mayNot: ["Gestão estrutural automática do projeto"],
  },
  {
    id: "DESENVOLVEDOR",
    layer: "project",
    label: "Desenvolvedor",
    responsibility: "Execução técnica operacional no projeto.",
    may: ["Criar itens, atualizar andamento atribuído e registrar evidências"],
    mayNot: ["Gestão, reprogramação ou homologação automática"],
  },
];
