import type { Snapshot } from "./types";

export type SetupStep = {
  id: string;
  title: string;
  description: string;
  href: string;
  complete: boolean;
  external?: boolean;
};

export function setupChecklist(data: Snapshot): SetupStep[] {
  const s = data.settings;
  const activeProfessionals = (data.professionals || []).filter(
    (professional) => professional.active,
  );
  const activeServices = data.services.filter(
    (service) => service.active && service.duration > 0 && service.price >= 0,
  );
  const phoneDigits = s.phone.replace(/\D/g, "");
  const validHours =
    Number.isInteger(s.opening) &&
    Number.isInteger(s.closing) &&
    s.closing > s.opening &&
    Number.isInteger(s.breakStart) &&
    Number.isInteger(s.breakEnd) &&
    s.breakEnd >= s.breakStart;
  const mainProfessional = activeProfessionals.find((p) => p.id === "ph");
  const professionalReady =
    activeProfessionals.length === 1 && mainProfessional
      ? mainProfessional.name === s.professional || s.professional === "PH"
      : activeProfessionals.length > 0;

  return [
    {
      id: "business",
      title: "Informações da barbearia",
      description: "Nome, profissional responsável e telefone de contato.",
      href: "/admin/gestao?area=configuracoes",
      complete:
        s.name.trim().length >= 2 &&
        s.professional.trim().length > 0 &&
        phoneDigits.length >= 10,
    },
    {
      id: "services",
      title: "Serviços e preços",
      description: "Mantenha ao menos um serviço ativo com duração definida.",
      href: "/admin/gestao?area=servicos",
      complete: activeServices.length > 0,
    },
    {
      id: "professionals",
      title: "Profissionais",
      description:
        activeProfessionals.length <= 1
          ? "O profissional principal atende sozinho. Cadastre a equipe se necessário."
          : "Confira quem está ativo na agenda e suas comissões.",
      href: "/admin/gestao?area=crescimento&tab=equipe",
      complete: professionalReady,
    },
    {
      id: "hours",
      title: "Expediente",
      description: "Confira horários, pausas e dias sem atendimento.",
      href: "/admin/gestao?area=crescimento&tab=agenda",
      complete: validHours,
    },
    {
      id: "booking-link",
      title: "Link público de agendamento",
      description:
        "A página /agendar está pronta quando há serviço e profissional ativos. Confira o endereço antes de divulgar.",
      href: "/agendar",
      complete: activeServices.length > 0 && activeProfessionals.length > 0,
      external: true,
    },
  ];
}
