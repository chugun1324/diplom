import { ChatType, Role } from "@prisma/client";
import { PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/utils/password.js";
import { buildLogin } from "../src/utils/login.js";

const prisma = new PrismaClient();

const groupsSeed = [
  { name: "Программирование", code: "P-301", year: 2025 },
  { name: "Информационные системы", code: "IS-201", year: 2025 },
  { name: "Сетевые технологии", code: "NT-202", year: 2025 },
  { name: "Кибербезопасность", code: "KB-101", year: 2025 }
];

const teachersSeed = [
  "Иванов Илья Игоревич",
  "Петрова Ольга Николаевна",
  "Сидоров Максим Алексеевич",
  "Кириллова Елена Викторовна",
  "Захаров Дмитрий Сергеевич",
  "Орлова Марина Андреевна"
];

const firstNames = ["Артем", "Иван", "Мария", "Анна", "Кирилл", "Владислав", "Софья", "Екатерина", "Тимур", "Данил"];
const lastNames = ["Смирнов", "Кузнецов", "Попов", "Васильев", "Соколов", "Михайлова", "Федоров", "Новиков", "Морозов", "Волков"];
const middleNames = ["Алексеевич", "Игоревич", "Андреевич", "Сергеевич", "Дмитриевна", "Ильинична", "Викторовна", "Павлович"];

function randomItem<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function randomStudentName() {
  return `${randomItem(lastNames)} ${randomItem(firstNames)} ${randomItem(middleNames)}`;
}

async function main() {
  await prisma.event.deleteMany();
  await prisma.eventProposal.deleteMany();
  await prisma.messageReceipt.deleteMany();
  await prisma.message.deleteMany();
  await prisma.chatParticipant.deleteMany();
  await prisma.directChat.deleteMany();
  await prisma.chat.deleteMany();
  await prisma.groupTeacher.deleteMany();
  await prisma.passwordResetToken.deleteMany();
  await prisma.adminAction.deleteMany();
  await prisma.auditLog.deleteMany();
  await prisma.user.deleteMany();
  await prisma.group.deleteMany();

  const adminPassword = "Admin123!";
  const admin = await prisma.user.create({
    data: {
      login: "admin",
      fullName: "Администратор CollegeChat",
      role: Role.ADMIN,
      passwordHash: await hashPassword(adminPassword),
      isActive: true
    }
  });

  const groups = [];
  for (const g of groupsSeed) {
    const group = await prisma.group.create({ data: g });
    groups.push(group);

    const groupChat = await prisma.chat.create({
      data: {
        type: ChatType.GROUP,
        title: `${group.name} (${group.code})`,
        groupId: group.id,
        createdById: admin.id
      }
    });

    await prisma.chatParticipant.create({
      data: {
        chatId: groupChat.id,
        userId: admin.id
      }
    });
  }

  const teachers = [];
  for (const fullName of teachersSeed) {
    const login = `${buildLogin(fullName)}_t`;
    const teacher = await prisma.user.create({
      data: {
        login,
        fullName,
        role: Role.TEACHER,
        passwordHash: await hashPassword("Teacher123!"),
        isActive: true
      }
    });
    teachers.push(teacher);
  }

  for (const group of groups) {
    const assigned = teachers.sort(() => 0.5 - Math.random()).slice(0, 2);
    const groupChat = await prisma.chat.findUniqueOrThrow({ where: { groupId: group.id } });

    for (const teacher of assigned) {
      await prisma.groupTeacher.create({
        data: {
          groupId: group.id,
          teacherId: teacher.id
        }
      });

      await prisma.chatParticipant.upsert({
        where: {
          chatId_userId: {
            chatId: groupChat.id,
            userId: teacher.id
          }
        },
        update: {},
        create: {
          chatId: groupChat.id,
          userId: teacher.id
        }
      });
    }
  }

  const students = [];
  for (let i = 0; i < 60; i += 1) {
    const fullName = randomStudentName();
    const group = randomItem(groups);
    const login = `${buildLogin(fullName, group.code)}_${i}`;

    const student = await prisma.user.create({
      data: {
        login,
        fullName,
        role: Role.STUDENT,
        passwordHash: await hashPassword("Student123!"),
        isActive: true,
        groupId: group.id
      }
    });

    students.push(student);

    const groupChat = await prisma.chat.findUniqueOrThrow({ where: { groupId: group.id } });
    await prisma.chatParticipant.create({
      data: {
        chatId: groupChat.id,
        userId: student.id
      }
    });
  }

  const allUsers = [admin, ...teachers, ...students];

  for (let i = 0; i < 15; i += 1) {
    const from = randomItem(allUsers);
    const to = randomItem(allUsers.filter((u) => u.id !== from.id));
    const [a, b] = from.id < to.id ? [from.id, to.id] : [to.id, from.id];

    const existing = await prisma.directChat.findUnique({
      where: {
        userAId_userBId: {
          userAId: a,
          userBId: b
        }
      }
    });

    let chatId: string;

    if (existing) {
      chatId = existing.chatId;
    } else {
      const chat = await prisma.chat.create({
        data: {
          type: ChatType.DIRECT,
          createdById: from.id,
          participants: {
            create: [{ userId: from.id }, { userId: to.id }]
          },
          directChat: {
            create: {
              userAId: a,
              userBId: b
            }
          }
        }
      });
      chatId = chat.id;
    }

    const message = await prisma.message.create({
      data: {
        chatId,
        senderId: from.id,
        content: `Тестовое сообщение #${i + 1}`,
        messageType: "TEXT"
      }
    });

    const participants = await prisma.chatParticipant.findMany({ where: { chatId } });
    await prisma.messageReceipt.createMany({
      data: participants.map((p) => ({
        messageId: message.id,
        userId: p.userId,
        status: p.userId === from.id ? "READ" : "DELIVERED",
        deliveredAt: new Date(),
        readAt: p.userId === from.id ? new Date() : null
      }))
    });

    await prisma.chat.update({
      where: { id: chatId },
      data: {
        lastMessageAt: new Date()
      }
    });
  }

  console.log("Seed completed");
  console.log("Admin login: admin / Admin123!");
  console.log("Teacher password: Teacher123!");
  console.log("Student password: Student123!");
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
