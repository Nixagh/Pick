import { ClanModel, IClan } from '../models/Clan.model';

export class ClanRepository {
  /** Return all clans sorted by order */
  async findAll(): Promise<any[]> {
    const docs = await ClanModel.find().sort({ order: 1, name: 1 }).lean<IClan[]>();
    return docs.map((d) => this.mapToClan(d));
  }

  async findById(id: string): Promise<any | null> {
    const doc = await ClanModel.findOne({ id }).lean<IClan>();
    return doc ? this.mapToClan(doc) : null;
  }

  async create(data: {
    id: string;
    name: string;
    description?: string;
    imageBase64?: string;
    imageMimeType?: string;
    imageUrl?: string;
    order?: number;
  }): Promise<any> {
    const doc = await ClanModel.create({
      ...data,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    return this.mapToClan(doc.toObject() as IClan);
  }

  async update(
    id: string,
    data: {
      name?: string;
      description?: string;
      imageBase64?: string;
      imageMimeType?: string;
      imageUrl?: string;
      order?: number;
    }
  ): Promise<any | null> {
    const doc = await ClanModel.findOneAndUpdate(
      { id },
      { ...data, updatedAt: new Date() },
      { returnDocument: 'after' }
    ).lean<IClan>();
    return doc ? this.mapToClan(doc) : null;
  }

  async delete(id: string): Promise<boolean> {
    const res = await ClanModel.deleteOne({ id });
    return res.deletedCount > 0;
  }

  /** Bulk upsert – used by the upload script */
  async upsertMany(
    clans: Array<{
      id: string;
      name: string;
      description?: string;
      imageBase64?: string;
      imageMimeType?: string;
      imageUrl?: string;
      order?: number;
    }>
  ): Promise<{ upserted: number }> {
    const ops = clans.map((c, idx) => ({
      updateOne: {
        filter: { id: c.id },
        update: {
          $set: {
            name: c.name,
            description: c.description ?? '',
            imageBase64: c.imageBase64,
            imageMimeType: c.imageMimeType ?? 'image/png',
            imageUrl: c.imageUrl,
            order: c.order ?? idx,
            updatedAt: new Date(),
          },
          $setOnInsert: {
            createdAt: new Date(),
          },
        },
        upsert: true,
      },
    }));
    const result = await ClanModel.bulkWrite(ops);
    return { upserted: result.upsertedCount + result.modifiedCount };
  }

  private mapToClan(doc: IClan): any {
    return {
      id: doc.id,
      name: doc.name,
      description: doc.description,
      // Return data-URI so browser can render directly
      image: doc.imageBase64
        ? `data:${doc.imageMimeType || 'image/png'};base64,${doc.imageBase64}`
        : doc.imageUrl ?? '',
      order: doc.order,
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }
}
