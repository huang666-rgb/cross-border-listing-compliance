import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  app.enableCors({ origin: 'http://localhost:5173' });

  const configService = app.get(ConfigService);
  const port = Number(configService.get('PORT') ?? 3000);
  try {
    await app.listen(port);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EADDRINUSE') {
      console.error(
        `端口 ${port} 已被占用：已经有一个后端在运行，请先停止旧实例（或关闭多余的终端）再启动。`,
      );
      process.exit(1);
    }
    throw error;
  }
}
await bootstrap();
