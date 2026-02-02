
from sqlalchemy.orm import Session
from database import SessionLocal, Asset, AssetType, Trade, AssetPrice

def inspect_and_clean():
    db: Session = SessionLocal()
    try:
        print("--- EXISTING ASSETS ---")
        assets = db.query(Asset).all()
        for a in assets:
            print(f"ID: {a.id} | Ticker: {a.ticker} | Type: {a.asset_type.value} | Qty: {a.quantity} | Name: {a.display_name}")

        print("\n--- CLEANING AAPL ---")
        aapl_assets = db.query(Asset).filter(Asset.ticker == "AAPL").all()
        
        if not aapl_assets:
            # Check for lingering Prices or Trades even if Asset is gone (unlikely for Trades due to cascade, but possible for Prices)
            # Or if Asset deletion failed previously
            print("No AAPL assets found in 'assets' table.")

        # Always check for lingering AssetPrice records
        print("\nChecking for AAPL Asset Prices...")
        prices = db.query(AssetPrice).filter(AssetPrice.ticker == "AAPL").all()
        if prices:
             print(f"Found {len(prices)} AAPL price records. Deleting...")
             for p in prices:
                 db.delete(p)
        else:
            print("No AAPL price records found.")

        # Cleanup Assets if found
        for asset in aapl_assets:
            print(f"Deleting AAPL asset: {asset.display_name} (ID: {asset.id})")
            
            # Manually delete prices linked by asset_id just in case
            linked_prices = db.query(AssetPrice).filter(AssetPrice.asset_id == asset.id).all()
            for lp in linked_prices:
                db.delete(lp)
                
            db.delete(asset)


        print("\n--- CLEANING ZERO QUANTITY ASSETS (Optional) ---")
        clean_zeros = True 
        if clean_zeros:
            zeros = db.query(Asset).filter(Asset.quantity == 0).all()
            for z in zeros:
                 print(f"Deleting 0-qty asset: {z.display_name} (ID: {z.id})")
                 # Check for prices linked to this asset
                 z_prices = db.query(AssetPrice).filter(AssetPrice.asset_id == z.id).all()
                 for p in z_prices:
                     db.delete(p)
                 db.delete(z)

        db.commit()
        print("Cleanup complete.")
        
    except Exception as e:
        print(f"Error: {e}")
        db.rollback()
    finally:
        db.close()

if __name__ == "__main__":
    inspect_and_clean()
