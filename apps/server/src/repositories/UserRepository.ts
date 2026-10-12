import { UserModel, IUser } from '../models/User.model';

export class UserRepository {
  async findById(userId: string): Promise<any | null> {
    const userDoc = await UserModel.findOne({ externalId: userId }).lean<IUser>();
    if (!userDoc) return null;
    return this.mapToUser(userDoc);
  }

  async findByDisplayName(displayName: string): Promise<any | null> {
    const userDoc = await UserModel.findOne({ displayName }).lean<IUser>();
    if (!userDoc) return null;
    return this.mapToUser(userDoc);
  }

  async findByExcelName(excelName: string): Promise<any | null> {
    // First try to find by displayName
    let user = await this.findByDisplayName(excelName);
    if (user) return user;
    
    // Then try to find by mapping (will be implemented)
    return null;
  }

  async findAll(): Promise<any[]> {
    const userDocs = await UserModel.find().lean<IUser[]>();
    return userDocs.map(doc => this.mapToUser(doc));
  }

  async upsertUser(userId: string, displayName: string, score: number, avatarUrl?: string): Promise<any> {
    const userDoc = await UserModel.findOneAndUpdate(
      { externalId: userId },
      {
        displayName,
        score,
        avatarUrl,
        $setOnInsert: {
          externalId: userId,
          createdAt: new Date(),
        },
      },
      { upsert: true, returnDocument: 'after' }
    );
    return this.mapToUser(userDoc);
  }

  async updateScore(userId: string, score: number): Promise<any | null> {
    const userDoc = await UserModel.findOneAndUpdate(
      { externalId: userId },
      { score },
      { returnDocument: 'after' }
    );
    return userDoc ? this.mapToUser(userDoc) : null;
  }

  private mapToUser(doc: IUser): any {
    return {
      externalId: doc.externalId,
      displayName: doc.displayName,
      score: doc.score,
      avatarUrl: doc.avatarUrl,
      createdAt: doc.createdAt,
    };
  }
}