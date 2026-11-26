package br.com.fade.barbearia.domain;

/** Máquina de estados da reserva: pendente → confirmada → concluída; cancelada/falta liberam a agenda. */
public final class AppointmentRules {
    private AppointmentRules() {
    }

    public record State(AppointmentStatus status, Attendance attendance) {
    }

    /**
     * @param action confirm | start | complete | cancel | no_show
     * @return novo estado
     */
    public static State transition(String action, AppointmentStatus status, Attendance attendance) {
        return switch (action) {
            case "confirm" -> {
                require(status == AppointmentStatus.PENDING);
                yield new State(AppointmentStatus.CONFIRMED, attendance);
            }
            case "start" -> {
                require(status == AppointmentStatus.CONFIRMED);
                if (attendance != Attendance.NOT_STARTED) {
                    throw new DomainException("O atendimento já foi iniciado.");
                }
                yield new State(AppointmentStatus.CONFIRMED, Attendance.IN_PROGRESS);
            }
            case "complete" -> {
                require(status == AppointmentStatus.CONFIRMED);
                if (attendance != Attendance.IN_PROGRESS) {
                    throw new DomainException("Inicie o atendimento antes de concluir.");
                }
                yield new State(AppointmentStatus.COMPLETED, Attendance.FINISHED);
            }
            case "cancel" -> {
                require(status.isOpen());
                yield new State(AppointmentStatus.CANCELLED, attendance);
            }
            case "no_show" -> {
                require(status.isOpen());
                yield new State(AppointmentStatus.NO_SHOW, attendance);
            }
            default -> throw new DomainException("Esta ação não é permitida no estado atual.");
        };
    }

    private static void require(boolean allowed) {
        if (!allowed) {
            throw new DomainException("Esta ação não é permitida no estado atual.");
        }
    }

    public static boolean canReschedule(AppointmentStatus status, Attendance attendance) {
        return status.isOpen() && attendance == Attendance.NOT_STARTED;
    }
}
