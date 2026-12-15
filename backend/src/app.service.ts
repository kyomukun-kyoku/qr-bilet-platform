import { BadRequestException, ForbiddenException, Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { RedisService } from './redis.service';
import { createHash, randomUUID } from 'crypto';

@Injectable()
export class AppService implements OnModuleInit {
  constructor(
    private prisma: PrismaService,
    private redis: RedisService,
  ) {}

  private hashPassword(password: string): string {
    return createHash('sha256').update(password).digest('hex');
  }

  private sanitizeUser(user: {
    id: number;
    fullName: string;
    email: string;
    role: string;
    balance: number;
    createdAt: Date;
  }) {
    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      balance: user.balance ?? 0,
      createdAt: user.createdAt,
    };
  }

  async onModuleInit() {
    const defaultPass = this.hashPassword('1234');

    const org1 = await this.prisma.users.upsert({
      where: { email: 'org1' },
      update: {},
      create: { fullName: 'Айдар (Ұйымдастырушы 1)', email: 'org1', password: defaultPass, role: 'ORGANIZER' },
    });

    const org2 = await this.prisma.users.upsert({
      where: { email: 'org2' },
      update: {},
      create: { fullName: 'Мадина (Ұйымдастырушы 2)', email: 'org2', password: defaultPass, role: 'ORGANIZER' },
    });

    await this.prisma.users.upsert({
      where: { email: 'user1' },
      update: {},
      create: { fullName: 'Нұрасыл (Көрермен 1)', email: 'user1', password: defaultPass, role: 'VIEWER', balance: 0 },
    });

    await this.prisma.users.upsert({
      where: { email: 'user2' },
      update: {},
      create: { fullName: 'Әлия (Көрермен 2)', email: 'user2', password: defaultPass, role: 'VIEWER', balance: 0 },
    });

    await this.prisma.users.upsert({
      where: { email: 'ctrl1' },
      update: {},
      create: { fullName: 'Ерлан (Бақылаушы)', email: 'ctrl1', password: defaultPass, role: 'CONTROLLER' },
    });

    const eventsCount = await this.prisma.events.count();
    if (eventsCount === 0) {
      await this.prisma.events.create({
        data: {
          title: 'Qazaq Music Fest 2026',
          description: 'Астанадағы ең ірі заманауи музыка, жанды дауыс және лазерлік шоу.',
          venue: 'Конгресс-орталық, Астана',
          coverUrl: 'linear-gradient(135deg, #2563eb 0%, #7c3aed 100%)',
          eventDate: new Date('2026-12-20T19:00:00Z'),
          organizerId: org1.id,
          tiers: {
            create: [
              { name: 'Стандарт (Танцпол)', price: 8000, totalSeats: 100, availableSeats: 100 },
              { name: 'Фан-зона', price: 15000, totalSeats: 50, availableSeats: 50 },
              { name: 'VIP Ложа', price: 30000, totalSeats: 20, availableSeats: 20 },
            ],
          },
        },
      });

      await this.prisma.events.create({
        data: {
          title: 'Astana Stand-Up Night',
          description: 'Үздік қазақстандық комиктердің үлкен әзіл кеші.',
          venue: 'Қазмедиа орталығы, Астана',
          coverUrl: 'linear-gradient(135deg, #d97706 0%, #dc2626 100%)',
          eventDate: new Date('2026-12-27T20:00:00Z'),
          organizerId: org2.id,
          tiers: {
            create: [
              { name: 'Балкон', price: 6000, totalSeats: 80, availableSeats: 80 },
              { name: 'Партер VIP', price: 14000, totalSeats: 30, availableSeats: 30 },
            ],
          },
        },
      });
    }
  }

  async register(body: { fullName: string; email: string; password: string }) {
    const login = (body.email || '').trim().toLowerCase();
    if (!login || !body.password) {
      throw new BadRequestException('Логин мен құпиясөзді толтырыңыз!');
    }
    const exists = await this.prisma.users.findUnique({ where: { email: login } });
    if (exists) {
      throw new BadRequestException('Бұл логин бұрын тіркелген!');
    }

    const user = await this.prisma.users.create({
      data: {
        fullName: (body.fullName || '').trim() || login,
        email: login,
        password: this.hashPassword(body.password),
        role: 'VIEWER',
        balance: 0,
      },
    });

    return this.sanitizeUser(user);
  }

  async login(body: { email: string; password: string }) {
    const login = (body.email || '').trim().toLowerCase();
    const user = await this.prisma.users.findUnique({ where: { email: login } });
    if (!user) {
      throw new BadRequestException('Мұндай логин табылмады!');
    }

    const hashed = this.hashPassword(body.password);
    if (user.password !== hashed && user.password !== body.password) {
      throw new BadRequestException('Құпиясөз қате!');
    }

    await this.prisma.loginLogs.create({
      data: {
        userId: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.role,
      },
    });

    return this.sanitizeUser(user);
  }

  async getUsers() {
    const users = await this.prisma.users.findMany({ orderBy: { id: 'asc' } });
    return users.map((u) => this.sanitizeUser(u));
  }

  async getUserById(id: number) {
    const user = await this.prisma.users.findUnique({ where: { id: Number(id) } });
    if (!user) throw new NotFoundException('Пайдаланушы табылмады');
    return this.sanitizeUser(user);
  }

  async topUpBalance(userId: number, body: { cardNumber: string; cvv: string; amount: number }) {
    const digits = (body.cardNumber || '').replace(/\s+/g, '');
    if (!/^\d{16}$/.test(digits)) {
      throw new BadRequestException('Карта нөмірі 16 саннан тұруы тиіс!');
    }
    const cvv = (body.cvv || '').trim();
    if (!/^\d{3}$/.test(cvv)) {
      throw new BadRequestException('CVV/CVC коды 3 саннан тұруы тиіс!');
    }
    const amount = Math.round(Number(body.amount));
    if (!amount || amount < 500 || amount > 1000000) {
      throw new BadRequestException('Толтыру сомасы 500 ₸ мен 1 000 000 ₸ аралығында болуы керек!');
    }

    const user = await this.prisma.users.findUnique({ where: { id: Number(userId) } });
    if (!user) throw new NotFoundException('Пайдаланушы табылмады!');

    const updated = await this.prisma.users.update({
      where: { id: user.id },
      data: { balance: { increment: amount } },
    });

    return this.sanitizeUser(updated);
  }

  async getEvents() {
    const cached = await this.redis.client.get('events:all');
    if (cached) return JSON.parse(cached);

    const events = await this.prisma.events.findMany({
      include: {
        tiers: { orderBy: { price: 'asc' } },
        organizer: { select: { id: true, fullName: true, email: true } },
        tickets: {
          include: {
            tier: true,
            viewer: { select: { id: true, fullName: true, email: true } },
          },
          orderBy: { purchasedAt: 'desc' },
        },
      },
      orderBy: { id: 'desc' },
    });
    await this.redis.client.set('events:all', JSON.stringify(events), 'EX', 10);
    return events;
  }

  async createEvent(body: {
    title: string;
    description: string;
    venue: string;
    coverUrl?: string;
    eventDate: string;
    organizerId: number;
    tiers: { name: string; price: number; totalSeats: number }[];
  }) {
    const organizer = await this.prisma.users.findUnique({ where: { id: Number(body.organizerId) } });
    if (!organizer || organizer.role !== 'ORGANIZER') {
      throw new ForbiddenException('Тек Ұйымдастырушы ғана іс-шара жасай алады!');
    }

    const event = await this.prisma.events.create({
      data: {
        title: body.title,
        description: body.description,
        venue: body.venue,
        coverUrl: body.coverUrl || 'linear-gradient(135deg, #059669 0%, #0284c7 100%)',
        eventDate: new Date(body.eventDate),
        organizerId: organizer.id,
        tiers: {
          create: body.tiers.map((t) => ({
            name: t.name,
            price: Number(t.price),
            totalSeats: Number(t.totalSeats),
            availableSeats: Number(t.totalSeats),
          })),
        },
      },
      include: { tiers: true },
    });
    await this.redis.client.del('events:all');
    return event;
  }

  async deleteEvent(eventId: number) {
    await this.prisma.checkInLogs.deleteMany({
      where: { ticket: { eventId: Number(eventId) } },
    });
    await this.prisma.tickets.deleteMany({ where: { eventId: Number(eventId) } });
    await this.prisma.events.delete({ where: { id: Number(eventId) } });
    await this.redis.client.del('events:all');
    return { deleted: true };
  }

  async buyTicket(body: { eventId: number; tierId: number; viewerId: number }) {
    const viewer = await this.prisma.users.findUnique({ where: { id: Number(body.viewerId) } });
    if (!viewer || viewer.role !== 'VIEWER') {
      throw new ForbiddenException('Тек Көрермен ғана билет сатып ала алады!');
    }

    return this.prisma.$transaction(async (tx) => {
      const freshViewer = await tx.users.findUnique({ where: { id: viewer.id } });
      const tier = await tx.ticketTiers.findUnique({ where: { id: Number(body.tierId) } });

      if (!tier || tier.availableSeats <= 0) {
        throw new BadRequestException('Бұл санатта бос орын қалмады!');
      }
      if (!freshViewer || (freshViewer.balance ?? 0) < tier.price) {
        throw new BadRequestException(
          `Жеке шотыңызда қаражат жеткіліксіз! Қажет: ${tier.price.toLocaleString('ru-RU')} ₸. Жеке кабинеттен шотты толтырыңыз.`,
        );
      }

      const updatedViewer = await tx.users.update({
        where: { id: freshViewer.id },
        data: { balance: { decrement: tier.price } },
      });

      await tx.ticketTiers.update({
        where: { id: tier.id },
        data: { availableSeats: { decrement: 1 } },
      });

      const qrToken = `QR-${randomUUID()}`;
      const ticket = await tx.tickets.create({
        data: {
          qrToken,
          eventId: Number(body.eventId),
          tierId: tier.id,
          viewerId: freshViewer.id,
          status: 'VALID',
        },
        include: { event: true, tier: true },
      });

      await tx.purchaseHistory.create({
        data: {
          ticketId: ticket.id,
          qrToken,
          viewerId: freshViewer.id,
          viewerName: freshViewer.fullName,
          viewerLogin: freshViewer.email,
          eventTitle: ticket.event.title,
          tierName: ticket.tier.name,
          price: tier.price,
        },
      });

      await this.redis.client.set(`ticket:${qrToken}`, 'VALID');
      await this.redis.client.del('events:all');
      return { ticket, user: this.sanitizeUser(updatedViewer) };
    });
  }

  async getMyTickets(viewerId: number) {
    return this.prisma.tickets.findMany({
      where: { viewerId: Number(viewerId) },
      include: { event: true, tier: true },
      orderBy: { purchasedAt: 'desc' },
    });
  }

  async scanTicket(body: { qrToken: string; controllerId?: number }) {
    let token = (body.qrToken || '').trim();
    if (token.includes('scan=')) {
      const match = token.match(/scan=([^&]+)/);
      if (match) token = decodeURIComponent(match[1]);
    }

    let controller = body.controllerId
      ? await this.prisma.users.findUnique({ where: { id: Number(body.controllerId) } })
      : null;
    if (!controller) {
      controller = await this.prisma.users.findFirst({ where: { role: 'CONTROLLER' } });
    }
    if (!controller) {
      throw new BadRequestException('Жүйеде Бақылаушы (Контролер) табылмады!');
    }

    const lockKey = `lock:scan:${token}`;
    const acquired = await this.redis.client.set(lockKey, '1', 'EX', 5, 'NX');
    if (!acquired) {
      throw new BadRequestException('Билет дәл қазір тексерілуде, сәл күтіңіз.');
    }

    const ticket = await this.prisma.tickets.findUnique({
      where: { qrToken: token },
      include: { event: true, tier: true, viewer: true },
    });

    if (!ticket) {
      const log = await this.prisma.checkInLogs.create({
        data: {
          scannedToken: token,
          controllerId: controller.id,
          isValid: false,
          message: 'Қате! Мұндай QR-билет базадан табылмады.',
        },
      });
      return { isValid: false, message: log.message };
    }

    if (ticket.status === 'USED') {
      const log = await this.prisma.checkInLogs.create({
        data: {
          ticketId: ticket.id,
          scannedToken: token,
          controllerId: controller.id,
          isValid: false,
          message: 'ҚАЙТАЛАНҒАН БИЛЕТ! Бұл билет бұрын сканерленіп, өшірілген.',
        },
      });
      return { isValid: false, message: log.message, ticket };
    }

    const updatedTicket = await this.prisma.tickets.update({
      where: { id: ticket.id },
      data: { status: 'USED', usedAt: new Date() },
      include: { event: true, tier: true, viewer: true },
    });

    await this.redis.client.set(`ticket:${token}`, 'USED');
    await this.redis.client.del('events:all');

    const log = await this.prisma.checkInLogs.create({
      data: {
        ticketId: ticket.id,
        scannedToken: token,
        controllerId: controller.id,
        isValid: true,
        message: 'РҰҚСАТ ЕТІЛДІ! Билет жарамды, сәтті өшірілді.',
      },
    });

    return { isValid: true, message: log.message, ticket: updatedTicket };
  }

  async getCheckInLogs() {
    return this.prisma.checkInLogs.findMany({
      include: {
        controller: true,
        ticket: { include: { event: true, tier: true, viewer: true } },
      },
      orderBy: { scannedAt: 'desc' },
      take: 30,
    });
  }
}
