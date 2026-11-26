import { Brand } from "@/components/shared";
export default function Privacy() {
  return (
    <div className="public-page">
      <header className="public-header">
        <a href="/agendar">
          <Brand publicBrand />
        </a>
      </header>
      <main className="privacy-content">
        <span className="eyebrow">TRANSPARÊNCIA</span>
        <h1>Seus dados, com cuidado.</h1>
        <p>
          Usamos nome, telefone, e-mail opcional e informações de atendimento
          para organizar reservas, atender você e manter os registros da
          barbearia. Não solicitamos dados de cartão.
        </p>
        <h2>Contato e preferências</h2>
        <p>
          Mensagens sobre novidades e vagas dependem da sua autorização. Você
          pode atualizar essa preferência em sua Minha Conta ou no perfil da
          reserva, usando o link pessoal de gerenciamento. Mensagens
          operacionais tratam da sua reserva.
        </p>
        <h2>Acesso aos seus dados</h2>
        <p>
          Sua Minha Conta permite consultar os agendamentos vinculados à sua
          sessão, editar o perfil e baixar seus dados. Reservas anteriores
          exigem o link pessoal daquela reserva para serem associadas. Um número
          de telefone não comprova titularidade. O link de visitante dá acesso
          somente àquela reserva. Para exportação completa, exclusão ou dúvidas,
          entre em contato com a barbearia pelos canais informados no
          agendamento. A equipe verifica sua identidade antes de atender
          solicitações.
        </p>
        <h2>Proteção e retenção</h2>
        <p>
          O painel é protegido por sessão. Informações de clientes não são
          publicadas. Registros operacionais são revisados após 24 meses sem
          atendimento; a remoção depende de solicitações, obrigações aplicáveis
          e necessidade dos registros financeiros. O responsável pela operação
          deve configurar e executar essa revisão conforme sua política.
        </p>
        <h2>Serviços externos</h2>
        <p>
          O botão de WhatsApp abre o serviço da Meta e não envia mensagens
          automaticamente. Integrações de e-mail, bancos e pagamentos só serão
          usadas quando configuradas pelo responsável. Cookies de sessão
          protegidos são usados para o acesso administrativo e para Minha Conta.
          A senha e o código de recuperação são armazenados somente como hashes.
          O código é pessoal, substituído após uso e não é enviado por canais
          externos.
        </p>
        <h2>Demonstração</h2>
        <p>
          O modo demonstrativo utiliza dados fictícios em um banco separado.
          Evite informar dados pessoais reais nesse ambiente.
        </p>
        <a className="btn primary" href="/agendar">
          Voltar ao agendamento
        </a>
      </main>
    </div>
  );
}
