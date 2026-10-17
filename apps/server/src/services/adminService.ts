import { UserRepository } from '../repositories/UserRepository';
import { SharePointFetcher } from '../utils/sharepointFetcher';
import { findBestNameMatch } from '../utils/excelParser';

export class AdminService {
  private userRepository = new UserRepository();
  private sharePointFetcher = new SharePointFetcher();

  /**
   * Get the SharePoint fetcher (for use in other services)
   */
  public getSharePointFetcher(): SharePointFetcher {
    return this.sharePointFetcher;
  }

  /**
   * Sync points from Excel file
   * 
   * @param excelUrl URL to SharePoint Excel file
   * @param namesToSync Optional array of specific names to sync. If not provided, syncs all names from Excel
   * @returns Sync result with processed/updated/notFound counts
   */
  public async syncPointsFromExcel(excelUrl: string, namesToSync?: string[]): Promise<any> {
    // Step 1: Fetch and parse Excel
    const excelData = await this.sharePointFetcher.fetchAndParseExcel(excelUrl);
    
    // Step 2: Filter if namesToSync is provided
    const playersToSync = namesToSync && namesToSync.length > 0
      ? excelData.filter(item => 
          namesToSync.some(targetName => 
            targetName.toLowerCase().trim() === item.name.toLowerCase().trim()
          )
        )
      : excelData;
    
    // Step 3: Get all users from DB for matching
    const allUsers = await this.userRepository.findAll();
    
    // Step 4: Process each player from Excel
    const processed: string[] = [];
    const updated: string[] = [];
    const notFoundNames: string[] = [];
    
    for (const excelItem of playersToSync) {
      processed.push(excelItem.name);
      
      // Try to find matching user
      const dbUsers = allUsers.map(u => ({ displayName: u.displayName, id: u.externalId }));
      const match = findBestNameMatch(excelItem.name, dbUsers, 70);
      
      if (match) {
        // Update user score - use Excel score if available, otherwise use existing score from DB
        const existingUser = allUsers.find(u => u.externalId === match.player.id);
        const existingScore = existingUser ? existingUser.score : 15;
        await this.userRepository.updateScore(match.player.id, excelItem.score ?? existingScore);
        updated.push(excelItem.name);
      } else {
        notFoundNames.push(excelItem.name);
      }
    }
    
    return {
      success: true,
      processed: processed.length,
      updated: updated.length,
      notFound: notFoundNames.length,
      notFoundNames,
      processedNames: processed,
      updatedNames: updated,
    };
  }

  public async getAllUsers(): Promise<any[]> {
    return await this.userRepository.findAll();
  }

  public async getUsersPaginated(page: number, limit: number, search?: string): Promise<{ users: any[]; total: number }> {
    return await this.userRepository.findPaginated(page, limit, search);
  }

  public async getUserById(userId: string): Promise<any | null> {
    return await this.userRepository.findById(userId);
  }

  public async upsertUser(userId: string, displayName: string, score: number, avatarUrl?: string): Promise<any> {
    return await this.userRepository.upsertUser(userId, displayName, score, avatarUrl);
  }

  public async updateUserScore(userId: string, score: number): Promise<any | null> {
    return await this.userRepository.updateScore(userId, score);
  }

  public async deleteUser(userId: string): Promise<boolean> {
    return await this.userRepository.deleteUser(userId);
  }
}