import { ArgumentMetadata, BadRequestException, Injectable, PipeTransform } from '@nestjs/common'
import { plainToInstance } from 'class-transformer'
import { ValidationError, validate } from 'class-validator'

@Injectable()
export class CustomValidationPipe implements PipeTransform {
  async transform(value: any, { metatype }: ArgumentMetadata) {
    if (!metatype || !this.toValidate(metatype)) {
      return value
    }

    const object = plainToInstance(metatype as new () => object, (value ?? {}) as Record<string, unknown>)
    const errors = await validate(object, { whitelist: true, forbidNonWhitelisted: true })

    if (errors.length > 0) {
      const messages = this.flattenErrors(errors)

      throw new BadRequestException({
        success: false,
        message: messages,
        error: 'InvalidPayload',
      })
    }

    return object
  }

  private flattenErrors(errors: ValidationError[], parentPath = ''): string[] {
    const messages: string[] = []

    for (const err of errors) {
      const propertyPath = parentPath ? `${parentPath}.${err.property}` : err.property
      if (err.constraints) {
        messages.push(...Object.values(err.constraints))
      }
      if (err.children && err.children.length > 0) {
        messages.push(...this.flattenErrors(err.children, propertyPath))
      } else if (!err.constraints) {
        messages.push(`${propertyPath} failed validation`)
      }
    }

    return messages
  }

  private toValidate(metatype: any): boolean {
    const types: any[] = [String, Boolean, Number, Array, Object]
    return !types.includes(metatype)
  }
}
