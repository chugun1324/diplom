export type Role = "ADMIN" | "TEACHER" | "STUDENT";

export type User = {
  id: string;
  login: string;
  fullName: string;
  role: Role;
  email: string | null;
  phone: string | null;
  isActive: boolean;
  groupId: string | null;
  createdAt: string;
};

export type Group = {
  id: string;
  name: string;
  code: string;
  year: number;
};

export type Chat = {
  id: string;
  type: "DIRECT" | "GROUP";
  title: string | null;
  group: {
    id: string;
    name: string;
    code: string;
  } | null;
  participants: User[];
  createdAt: string;
  lastMessageAt: string | null;
  unreadCount?: number;
};

export type MessageReceipt = {
  messageId: string;
  userId: string;
  status: "DELIVERED" | "READ";
  deliveredAt: string;
  readAt: string | null;
};

export type Message = {
  id: string;
  chatId: string;
  sender: User;
  content: string;
  messageType: "TEXT" | "EMOJI" | "MEDIA";
  mediaUrl: string | null;
  createdAt: string;
  receipts: MessageReceipt[];
};

export type CalendarEvent = {
  id: string;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string | null;
  source: "ADMIN" | "PROPOSAL";
  createdAt: string;
};

export type EventProposal = {
  id: string;
  title: string;
  description: string;
  startsAt: string;
  endsAt: string | null;
  status: "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED";
  reviewComment?: string | null;
  reviewedAt?: string | null;
  createdAt: string;
  proposer?: {
    id: string;
    fullName: string;
    login: string;
    role: Role;
  };
};
