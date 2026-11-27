import { INestApplicationContext } from '@nestjs/common'
import { IoAdapter } from '@nestjs/platform-socket.io'
import { createAdapter } from '@socket.io/redis-adapter'
import Redis from 'ioredis'
import { Server, ServerOptions } from 'socket.io'

export function parseCorsOrigins(raw: string | undefined, nodeEnv: string | undefined): string[] | boolean {
  const origins = (raw ?? '')
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean)

  if (origins.length > 0) {
    return origins
  }

  return nodeEnv === 'production' ? false : true
}

export class RedisIoAdapter extends IoAdapter {
  private pubClient?: Redis
  private subClient?: Redis
  private adapterConstructor?: ReturnType<typeof createAdapter>

  constructor(
    appOrHttpServer: INestApplicationContext,
    private readonly corsOrigins: string[] | boolean = true,
  ) {
    super(appOrHttpServer)
  }

  connectToRedis(redisUrl: string): void {
    this.pubClient = new Redis(redisUrl)
    this.subClient = this.pubClient.duplicate()
    this.adapterConstructor = createAdapter(this.pubClient, this.subClient)
  }

  createIOServer(port: number | undefined, options?: ServerOptions): Server {
    const serverOptions = {
      ...options,
      cors: {
        origin: this.corsOrigins,
        credentials: true,
      },
    } as ServerOptions

    const server = super.createIOServer(port, serverOptions) as Server
    if (this.adapterConstructor) {
      server.adapter(this.adapterConstructor)
    }
    return server
  }

  async close(server: Parameters<IoAdapter['close']>[0]): Promise<void> {
    await super.close(server)
    await Promise.all([
      this.pubClient?.quit().catch(() => this.pubClient?.disconnect()),
      this.subClient?.quit().catch(() => this.subClient?.disconnect()),
    ])
  }
}
