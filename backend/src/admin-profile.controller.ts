import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  OnModuleInit,
  Param,
  ParseIntPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { PrismaService } from './prisma.service';

@Controller('api')
export class AdminProfileController implements OnModuleInit {
  constructor(private readonly prisma: PrismaService) {}

  // Автоматически создаёт главного админа в PostgreSQL при запуске сервера
  async onModuleInit() {
    try {
      await this.prisma.users.upsert({
        where: { email: 'admin1' },
        update: {},
        create: {
          email: 'admin1',
          password: '1234',
          fullName: 'Бас Әкімші (Admin)',
          role: 'ADMIN' as any,
          balance: 0,
        },
      });
    } catch (err: any) {
      console.error('Admin seed skipped:', err?.message);
    }
  }

  // 1. Обновление личного профиля (ник, логин, пароль) любым пользователем
  @Patch('users/:id/profile')
  async updateOwnProfile(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { fullName?: string; email?: string; newPassword?: string },
  ) {
    const existing = await this.prisma.users.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundException('Пайдаланушы табылмады');
    }

    const nextEmail = (body.email ?? existing.email).trim();
    const nextName = (body.fullName ?? existing.fullName).trim();

    if (!nextEmail || !nextName) {
      throw new BadRequestException('Аты-жөні мен логин бос болмауы керек');
    }

    const duplicate = await this.prisma.users.findFirst({
      where: {
        email: nextEmail,
        NOT: { id },
      },
    });
    if (duplicate) {
      throw new BadRequestException('Бұл логин бос емес, басқа логин таңдаңыз');
    }

    const dataToUpdate: any = {
      fullName: nextName,
      email: nextEmail,
    };

    if (body.newPassword && body.newPassword.trim().length > 0) {
      if (body.newPassword.trim().length < 4) {
        throw new BadRequestException('Құпиясөз кемінде 4 таңбадан тұруы керек');
      }
      dataToUpdate.password = body.newPassword.trim();
    }

    const updated = await this.prisma.users.update({
      where: { id },
      data: dataToUpdate,
    });

    const { password, ...safeUser } = updated;
    return safeUser;
  }

  // 2. Админ-панель: список всех пользователей по ролям
  @Get('admin/users')
  async getAllUsersForAdmin() {
    const users = await this.prisma.users.findMany({
      orderBy: { id: 'asc' },
      include: {
        _count: {
          select: {
            tickets: true,
            events: true,
          },
        },
      },
    });

    return users.map(({ password, ...u }) => u);
  }

  // 3. Админ-панель: создание нового Организатора или Контролёра
  @Post('admin/users')
  async createStaffUser(
    @Body() body: { fullName: string; email: string; password: string; role: string },
  ) {
    const fullName = (body.fullName || '').trim();
    const email = (body.email || '').trim();
    const password = (body.password || '').trim();
    const role = body.role;

    if (!fullName || !email || !password) {
      throw new BadRequestException('Барлық өрістерді толтырыңыз');
    }
    if (!['ORGANIZER', 'CONTROLLER'].includes(role)) {
      throw new BadRequestException('Тек ORGANIZER немесе CONTROLLER рөлін қосуға болады');
    }

    const exists = await this.prisma.users.findUnique({ where: { email } });
    if (exists) {
      throw new BadRequestException('Бұл логин жүйеде бұрыннан бар');
    }

    const created = await this.prisma.users.create({
      data: {
        fullName,
        email,
        password,
        role: role as any,
        balance: 0,
      },
    });

    const { password: _, ...safeUser } = created;
    return safeUser;
  }

  // 4. Админ-панель: редактирование логина/пароля/имени Организатора или Контролёра
  @Patch('admin/users/:id')
  async updateStaffUser(
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { fullName?: string; email?: string; password?: string; role?: string },
  ) {
    const target = await this.prisma.users.findUnique({ where: { id } });
    if (!target) {
      throw new NotFoundException('Пайдаланушы табылмады');
    }
    if (target.role === 'VIEWER') {
      throw new BadRequestException('Қарапайым көрермендердің логині мен құпиясөзін әкімші өзгерте алмайды');
    }

    const nextEmail = (body.email ?? target.email).trim();
    const duplicate = await this.prisma.users.findFirst({
      where: { email: nextEmail, NOT: { id } },
    });
    if (duplicate) {
      throw new BadRequestException('Бұл логин бос емес');
    }

    const data: any = {
      fullName: (body.fullName ?? target.fullName).trim(),
      email: nextEmail,
    };
    if (body.role && ['ORGANIZER', 'CONTROLLER'].includes(body.role)) {
      data.role = body.role as any;
    }
    if (body.password && body.password.trim().length > 0) {
      data.password = body.password.trim();
    }

    const updated = await this.prisma.users.update({
      where: { id },
      data,
    });

    const { password: _, ...safeUser } = updated;
    return safeUser;
  }

  // 5. Админ-панель: удаление сотрудника
  @Delete('admin/users/:id')
  async deleteUserByAdmin(@Param('id', ParseIntPipe) id: number) {
    const target = await this.prisma.users.findUnique({ where: { id } });
    if (!target) {
      throw new NotFoundException('Пайдаланушы табылмады');
    }
    if ((target.role as string) === 'ADMIN') {
      throw new BadRequestException('Бас әкімшіні өшіруге болмайды');
    }
    try {
      await this.prisma.users.delete({ where: { id } });
      return { ok: true };
    } catch {
      throw new BadRequestException(
        'Бұл қызметкерге байланысты іс-шаралар немесе журнал жазбалары бар, алдымен соларды өшіріңіз',
      );
    }
  }

  // 6. Организатор: редактирование уже опубликованного мероприятия и цен/мест
  @Patch('events/:id')
  async updateEvent(
    @Param('id', ParseIntPipe) id: number,
    @Body()
    body: {
      title: string;
      description: string;
      venue: string;
      coverUrl: string;
      eventDate: string;
      tiers: Array<{ id?: number; name: string; price: number; totalSeats: number }>;
    },
  ) {
    const existingEvent = await this.prisma.events.findUnique({
      where: { id },
      include: {
        tiers: {
          include: {
            _count: { select: { tickets: true } },
          },
        },
      },
    });

    if (!existingEvent) {
      throw new NotFoundException('Іс-шара табылмады');
    }

    const incomingTiers = Array.isArray(body.tiers) ? body.tiers : [];
    const incomingIds = new Set(incomingTiers.filter((t) => t.id).map((t) => Number(t.id)));

    // Удаляем только те старые тарифы, по которым ещё не было продано ни одного билета
    for (const oldTier of existingEvent.tiers) {
      if (!incomingIds.has(oldTier.id)) {
        if (oldTier._count.tickets > 0) {
          throw new BadRequestException(
            `«${oldTier.name}» санатында сатылған билеттер бар (${oldTier._count.tickets} дана), оны өшіруге болмайды`,
          );
        }
        await this.prisma.ticketTiers.delete({ where: { id: oldTier.id } });
      }
    }

    // Обновляем существующие тарифы и создаём новые
    for (const tier of incomingTiers) {
      const cleanName = (tier.name || 'Стандарт').trim();
      const cleanPrice = Math.max(0, Number(tier.price) || 0);
      const requestedSeats = Math.max(1, Number(tier.totalSeats) || 1);

      if (tier.id) {
        const matched = existingEvent.tiers.find((t) => t.id === Number(tier.id));
        const soldCount = matched ? matched._count.tickets : 0;
        const safeTotalSeats = Math.max(soldCount, requestedSeats);
        const safeAvailableSeats = Math.max(0, safeTotalSeats - soldCount);

        await this.prisma.ticketTiers.update({
          where: { id: Number(tier.id) },
          data: {
            name: cleanName,
            price: cleanPrice,
            totalSeats: safeTotalSeats,
            availableSeats: safeAvailableSeats,
          },
        });
      } else {
        await this.prisma.ticketTiers.create({
          data: {
            eventId: id,
            name: cleanName,
            price: cleanPrice,
            totalSeats: requestedSeats,
            availableSeats: requestedSeats,
          },
        });
      }
    }

    return this.prisma.events.update({
      where: { id },
      data: {
        title: body.title,
        description: body.description,
        venue: body.venue,
        coverUrl: body.coverUrl,
        eventDate: new Date(body.eventDate),
      },
      include: {
        organizer: true,
        tiers: true,
        tickets: {
          include: {
            viewer: true,
            tier: true,
          },
        },
      },
    });
  }
}
