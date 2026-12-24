
import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  OneToMany,
} from 'typeorm';

import { Post } from '../../posts/entities/post.entity';
import { Advertisement } from 'src/advertisements/entities/advertisement.entity';

@Entity({ name: 'post_media' })
export class PostMedia {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  postId: string;

  @Column({ type: 'varchar', length: 20 })
  mediaType: string;

  @Column({ type: 'text' })
  fileUrl: string;//fileUrl is used by the frontend to display an image.

  @Column({
    type: 'text',
    nullable: true,
    unique: true,
  })
  blobName: string | null;//blobName is used by the backend to locate, retrieve or delete the image in Azure.

  @Column({ type: 'varchar', length: 255 })
  fileName: string;

  @Column({ type: 'int', default: 0 })
  sortOrder: number;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @ManyToOne(() => Post, (post) => post.media, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'postId' })
  post: Post;

  @OneToMany(
    () => Advertisement,
    (advertisement) => advertisement.post,
    )
  advertisements: Advertisement[];
}
