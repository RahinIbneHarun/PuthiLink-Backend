import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import {
  BlobServiceClient,
  ContainerClient,
} from '@azure/storage-blob';

import { Readable } from 'node:stream';
import sharp from 'sharp';

@Injectable()
export class StorageService {
  private readonly containerClient: ContainerClient;

  constructor() {
    const connectionString = process.env.AZURE_STORAGE_CONNECTION_STRING;

    const containerName = process.env.AZURE_STORAGE_CONTAINER || 'post-images';

    if (!connectionString) {
      throw new Error(
        'Azure storage connection string is missing',
      );
    }

    const blobServiceClient = BlobServiceClient.fromConnectionString( connectionString, );

    this.containerClient = blobServiceClient.getContainerClient(containerName);
  }

  async uploadImage(
    blobName: string,
    file: Express.Multer.File,
  ) {
    const imageBuffer = await this.processImage(file);

    const blockBlobClient = this.containerClient.getBlockBlobClient(blobName);

    await blockBlobClient.uploadData(imageBuffer, {
      blobHTTPHeaders: {
        blobContentType: 'image/webp',
      },
      conditions: {
        ifNoneMatch: '*',
      },
    });

    return {
      blobName,
      fileName: blobName.split('/').pop()!,
      mediaType: 'image',
    };
  }

  private async processImage(
    file: Express.Multer.File,
  ): Promise<Buffer> {
    const allowedFormats = ['jpeg', 'png', 'webp'];

    if (!file.buffer?.length) {
      throw new BadRequestException('Empty image file');
    }

    if (file.buffer.length > 5 * 1024 * 1024) {
      throw new BadRequestException('Image is too large');
    }

    try {
      const image = sharp(file.buffer, {
        limitInputPixels: 25_000_000,
      });

      const metadata = await image.metadata();

      if (
        !metadata.format ||
        !allowedFormats.includes(metadata.format) ||
        (metadata.pages ?? 1) > 1
      ) {
        throw new Error('Unsupported image format');
      }

      return await image
        .rotate()
        .resize({
          width: 1600,
          height: 1600,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .webp({ quality: 85 })
        .toBuffer();

    } catch {
      throw new BadRequestException(
        'Invalid or unsupported image file',
      );
    }
  }

  async downloadImage(blobName: string): Promise<Readable> {
    const blobClient =
      this.containerClient.getBlobClient(blobName);

    try {
      const response = await blobClient.download();

      if (!response.readableStreamBody) {
        throw new NotFoundException('Image not found');
      }

      return response.readableStreamBody as Readable;

    } catch (error) {
      if ((error as { statusCode?: number }).statusCode === 404) {
        throw new NotFoundException('Image not found');
      }

      throw error;
    }
  }

  async deleteImage(blobName: string) {
    const blobClient =
      this.containerClient.getBlockBlobClient(blobName);

    await blobClient.deleteIfExists();
  }
}