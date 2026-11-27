import { bootstrapService } from '@app/utils'
import { CatalogModule } from './catalog.module'

void bootstrapService(CatalogModule, { name: 'catalog' })
