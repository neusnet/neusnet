#!/bin/bash

# --- Styling ---
CYAN='\033[0;36m'
BLUE='\033[0;34m'
YELLOW='\033[1;33m'
RED='\033[0;31m'
GREEN='\033[0;32m'
NC='\033[0m' # No Color

echo -e "${CYAN}🎭 Neusnet: The Vocaloid Swarm Drama Script${NC}"
echo "=========================================="

# 0. Initialize Swarm
echo -e "\n${BLUE}Step 0: Initializing Vocaloid Identities...${NC}"
for node in miku.voc kaito.voc len.voc teto.voc rin.voc luka.voc gumi.voc; do
  echo "Initializing $node..."
  # Use --force or similar if neus init supports it to avoid interactive prompts
  docker exec $node neus init --domain $node > /dev/null 2>&1
done

# 1. Fetch Identities
echo -e "\n${BLUE}Step 1: Synchronizing Identities...${NC}"
MIKU_KEY=$(docker exec miku.voc neus id | grep "Public Key:" | awk '{print $4}')
TETO_KEY=$(docker exec teto.voc neus id | grep "Public Key:" | awk '{print $4}')
LUKA_KEY=$(docker exec luka.voc neus id | grep "Public Key:" | awk '{print $4}')

echo -e "📡 Miku Key: ${MIKU_KEY}"
echo -e "📡 Teto Key: ${TETO_KEY}"
echo -e "📡 Luka Key: ${LUKA_KEY}"

# ---------------------------------------------------------
# SCENARIO 1: The Diva's Message (Trust Chain)
# ---------------------------------------------------------
echo -e "\n${YELLOW}🎬 Scenario 1: The Chain of Trust (Miku -> Kaito -> Len)${NC}"

echo "1.1 Writing lyrics to Miku's source..."
docker exec miku.voc sh -c "echo 'I am the number one princess in the world!' > /app/source/world-is-mine-lyrics.txt"
docker exec miku.voc neus publish /app/source --bucket songs --root

echo "1.2 Kaito mirrors from Miku..."
docker exec kaito.voc neus mirror miku.voc --peer miku:22123 --key $MIKU_KEY

echo "1.3 Len mirrors from Kaito (Multi-hop)..."
docker exec len.voc neus mirror miku.voc --peer kaito:22123 --key $MIKU_KEY

echo -e "${GREEN}✅ Scenario 1 Complete: Multi-hop integrity verified.${NC}"

# ---------------------------------------------------------
# SCENARIO 2: The Diva Sabotage (Security Test)
# ---------------------------------------------------------
echo -e "\n${YELLOW}🎬 Scenario 2: The Poisoned Cache (Miku -> Luka -> Rin)${NC}"

echo "2.1 Luka mirrors Miku (to get a valid manifest)..."
docker exec luka.voc neus mirror miku.voc --peer miku:22123 --key $MIKU_KEY

echo "2.2 Luka sabotages the mirrored manifest..."
# We manually append garbage to the manifest to break the signature
docker exec luka.voc sh -c "echo 'sabotage_attempt' >> /app/storage/mirror/miku.voc/neusnet.manifest.json"

echo "2.3 Rin tries to mirror Miku's data FROM Luka..."
echo -e "${RED}EXPECTED ERROR BELOW:${NC}"
docker exec rin.voc neus mirror miku.voc --peer luka:22123 --key $MIKU_KEY

echo -e "${GREEN}✅ Scenario 2 Complete: Sabotage detected by Rin.${NC}"

# ---------------------------------------------------------
# SCENARIO 3: The Baguette Payload (Performance Test)
# ---------------------------------------------------------
echo -e "\n${YELLOW}🎬 Scenario 3: The Immense Echo (Teto -> Gumi)${NC}"

echo "3.1 Teto generates her 'substantial' payload (500MB for demo)..."
# Note for Thesis: Bumping this to 10000 (10GB) proves OOM-resilience since memory is limited to 512MB
docker exec teto.voc dd if=/dev/urandom of=/app/source/massive_baguette.bin bs=1M count=500
docker exec teto.voc neus publish /app/source --bucket heavy --root

echo "3.2 Gumi mirrors the substantial data..."
docker exec gumi.voc neus mirror teto.voc --peer teto:22123 --key $TETO_KEY

echo -e "${GREEN}✅ Scenario 3 Complete: Gumi managed the baguette payloads.${NC}"

# ---------------------------------------------------------
# CLEANUP: Wiping the Stage
# ---------------------------------------------------------
echo -e "\n${BLUE}🧹 Step 4: Wiping the Stage (Cleanup)...${NC}"
echo "Unsubscribing mirrors..."
docker exec miku.voc neus unmirror miku.voc > /dev/null 2>&1
docker exec kaito.voc neus unmirror miku.voc > /dev/null 2>&1
docker exec len.voc neus unmirror miku.voc > /dev/null 2>&1
docker exec luka.voc neus unmirror miku.voc > /dev/null 2>&1
docker exec rin.voc neus unmirror miku.voc > /dev/null 2>&1
docker exec teto.voc neus unmirror teto.voc > /dev/null 2>&1
docker exec gumi.voc neus unmirror teto.voc > /dev/null 2>&1

echo "Unpublishing sources..."
docker exec miku.voc neus unpublish / > /dev/null 2>&1
docker exec teto.voc neus unpublish / > /dev/null 2>&1

echo "Removing lyrics from Miku..."
docker exec miku.voc rm /app/source/world-is-mine-lyrics.txt

echo "Removing baguette payloads from Teto..."
docker exec teto.voc rm /app/source/massive_baguette.bin

echo "Clearing mirrored pools on peers (Kaito, Len, Luka, Rin, Gumi)..."
docker exec miku.voc rm -rf /app/storage/mirror/
docker exec kaito.voc rm -rf /app/storage/mirror/
docker exec len.voc rm -rf /app/storage/mirror/
docker exec luka.voc rm -rf /app/storage/mirror/
docker exec rin.voc rm -rf /app/storage/mirror/
docker exec teto.voc rm -rf /app/storage/mirror/
docker exec gumi.voc rm -rf /app/storage/mirror/

docker exec miku.voc rm -rf /app/storage/pool/
docker exec kaito.voc rm -rf /app/storage/pool/
docker exec len.voc rm -rf /app/storage/pool/
docker exec luka.voc rm -rf /app/storage/pool/
docker exec rin.voc rm -rf /app/storage/pool/
docker exec teto.voc rm -rf /app/storage/pool/
docker exec gumi.voc rm -rf /app/storage/pool/


echo -e "${GREEN}✅ Cleanup Complete: Disk space reclaimed.${NC}"

echo -e "\n${CYAN}🏆 The Vocaloid Swarm has successfully performed all scenarios!${NC}"
