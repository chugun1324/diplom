import { ProposalStatus, Role } from "@prisma/client";
import { prisma } from "../config/prisma.js";
import { HttpError } from "../utils/httpError.js";
import { writeAuditLog } from "../utils/audit.js";

type EventInput = {
  title: string;
  description: string;
  startsAt: Date;
  endsAt?: Date;
};

type ProposalInput = EventInput;

function ensureFutureDate(date: Date, message: string) {
  if (Number.isNaN(date.getTime())) {
    throw new HttpError(400, "Некорректная дата");
  }
  if (date.getTime() <= Date.now()) {
    throw new HttpError(400, message);
  }
}

function ensureValidRange(startsAt: Date, endsAt?: Date) {
  if (!endsAt) {
    return;
  }
  if (Number.isNaN(endsAt.getTime())) {
    throw new HttpError(400, "Некорректное время окончания");
  }
  if (endsAt.getTime() <= startsAt.getTime()) {
    throw new HttpError(400, "Время окончания должно быть позже начала");
  }
}

export async function expireOutdatedProposals() {
  await prisma.eventProposal.updateMany({
    where: {
      status: ProposalStatus.PENDING,
      startsAt: {
        lt: new Date()
      }
    },
    data: {
      status: ProposalStatus.EXPIRED,
      reviewedAt: new Date(),
      reviewComment: "Авто-отклонено: время мероприятия прошло"
    }
  });
}

export async function listEventsInRange(from: Date, to: Date) {
  return prisma.event.findMany({
    where: {
      startsAt: {
        gte: from,
        lte: to
      }
    },
    orderBy: [{ startsAt: "asc" }],
    select: {
      id: true,
      title: true,
      description: true,
      startsAt: true,
      endsAt: true,
      source: true,
      createdAt: true
    }
  });
}

export async function createEventByAdmin(input: EventInput, adminId: string) {
  ensureFutureDate(input.startsAt, "Нельзя создать мероприятие в прошлом");
  ensureValidRange(input.startsAt, input.endsAt);

  const event = await prisma.event.create({
    data: {
      title: input.title,
      description: input.description,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      source: "ADMIN",
      createdById: adminId
    }
  });

  await writeAuditLog("EVENT_CREATED", adminId, { eventId: event.id, source: "ADMIN" });
  return event;
}

export async function submitProposal(input: ProposalInput, proposerId: string, role: Role) {
  if (role === Role.ADMIN) {
    throw new HttpError(403, "Администратор создает мероприятия напрямую");
  }

  ensureFutureDate(input.startsAt, "Нельзя подать заявку на прошедшее время");
  ensureValidRange(input.startsAt, input.endsAt);

  const proposal = await prisma.eventProposal.create({
    data: {
      title: input.title,
      description: input.description,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      proposerId,
      status: ProposalStatus.PENDING
    },
    select: {
      id: true,
      title: true,
      description: true,
      startsAt: true,
      endsAt: true,
      proposerId: true,
      status: true,
      createdAt: true
    }
  });

  await writeAuditLog("EVENT_PROPOSAL_CREATED", proposerId, { proposalId: proposal.id });
  return proposal;
}

export async function listMyProposals(userId: string) {
  await expireOutdatedProposals();

  return prisma.eventProposal.findMany({
    where: {
      proposerId: userId
    },
    orderBy: [{ createdAt: "desc" }],
    select: {
      id: true,
      title: true,
      description: true,
      startsAt: true,
      endsAt: true,
      status: true,
      reviewComment: true,
      reviewedAt: true,
      createdAt: true
    }
  });
}

export async function listAdminProposals() {
  await expireOutdatedProposals();

  return prisma.eventProposal.findMany({
    where: {
      status: {
        in: [ProposalStatus.PENDING, ProposalStatus.APPROVED, ProposalStatus.REJECTED, ProposalStatus.EXPIRED]
      }
    },
    orderBy: [{ createdAt: "desc" }],
    include: {
      proposer: {
        select: {
          id: true,
          fullName: true,
          login: true,
          role: true
        }
      },
      reviewedBy: {
        select: {
          id: true,
          fullName: true,
          login: true
        }
      },
      event: {
        select: {
          id: true,
          startsAt: true
        }
      }
    }
  });
}

export async function getPendingProposalsCount() {
  await expireOutdatedProposals();

  return prisma.eventProposal.count({
    where: {
      status: ProposalStatus.PENDING
    }
  });
}

export async function approveProposal(proposalId: string, adminId: string) {
  return prisma.$transaction(async (tx) => {
    const proposal = await tx.eventProposal.findUnique({ where: { id: proposalId } });

    if (!proposal) {
      throw new HttpError(404, "Заявка не найдена");
    }

    if (proposal.status !== ProposalStatus.PENDING) {
      throw new HttpError(400, "Заявка уже обработана");
    }

    if (proposal.startsAt.getTime() <= Date.now()) {
      await tx.eventProposal.update({
        where: { id: proposalId },
        data: {
          status: ProposalStatus.EXPIRED,
          reviewedById: adminId,
          reviewedAt: new Date(),
          reviewComment: "Авто-отклонено при обработке: время прошло"
        }
      });
      throw new HttpError(400, "Нельзя принять заявку: дата мероприятия уже прошла");
    }

    const event = await tx.event.create({
      data: {
        title: proposal.title,
        description: proposal.description,
        startsAt: proposal.startsAt,
        endsAt: proposal.endsAt,
        source: "PROPOSAL",
        createdById: adminId,
        proposalId: proposal.id
      }
    });

    const updatedProposal = await tx.eventProposal.update({
      where: { id: proposal.id },
      data: {
        status: ProposalStatus.APPROVED,
        reviewedById: adminId,
        reviewedAt: new Date(),
        reviewComment: "Заявка принята"
      }
    });

    await writeAuditLog("EVENT_PROPOSAL_APPROVED", adminId, { proposalId, eventId: event.id });

    return {
      proposal: updatedProposal,
      event
    };
  });
}

export async function rejectProposal(proposalId: string, adminId: string, reviewComment?: string) {
  const proposal = await prisma.eventProposal.findUnique({ where: { id: proposalId } });

  if (!proposal) {
    throw new HttpError(404, "Заявка не найдена");
  }

  if (proposal.status !== ProposalStatus.PENDING) {
    throw new HttpError(400, "Заявка уже обработана");
  }

  const updated = await prisma.eventProposal.update({
    where: { id: proposalId },
    data: {
      status: proposal.startsAt.getTime() <= Date.now() ? ProposalStatus.EXPIRED : ProposalStatus.REJECTED,
      reviewedById: adminId,
      reviewedAt: new Date(),
      reviewComment: reviewComment || (proposal.startsAt.getTime() <= Date.now() ? "Авто-отклонено: время прошло" : "Заявка отклонена")
    }
  });

  await writeAuditLog("EVENT_PROPOSAL_REJECTED", adminId, { proposalId });
  return updated;
}
