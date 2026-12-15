import { Body, Controller, Delete, Get, Param, Post } from '@nestjs/common';
import { AppService } from './app.service';

@Controller('api')
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Post('auth/register')
  register(@Body() body: any) {
    return this.appService.register(body);
  }

  @Post('auth/login')
  login(@Body() body: any) {
    return this.appService.login(body);
  }

  @Get('users')
  getUsers() {
    return this.appService.getUsers();
  }

  @Get('users/:id')
  getUserById(@Param('id') id: string) {
    return this.appService.getUserById(Number(id));
  }

  @Post('users/:id/topup')
  topUpBalance(@Param('id') id: string, @Body() body: any) {
    return this.appService.topUpBalance(Number(id), body);
  }

  @Get('events')
  getEvents() {
    return this.appService.getEvents();
  }

  @Post('events')
  createEvent(@Body() body: any) {
    return this.appService.createEvent(body);
  }

  @Delete('events/:id')
  deleteEvent(@Param('id') id: string) {
    return this.appService.deleteEvent(Number(id));
  }

  @Post('tickets/buy')
  buyTicket(@Body() body: any) {
    return this.appService.buyTicket(body);
  }

  @Get('tickets/my/:viewerId')
  getMyTickets(@Param('viewerId') viewerId: string) {
    return this.appService.getMyTickets(Number(viewerId));
  }

  @Post('checkin/scan')
  scanTicket(@Body() body: any) {
    return this.appService.scanTicket(body);
  }

  @Get('checkin/logs')
  getCheckInLogs() {
    return this.appService.getCheckInLogs();
  }
}
