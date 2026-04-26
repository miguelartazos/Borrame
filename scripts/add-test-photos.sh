#!/bin/bash

# Create temp directory for test images
TEMP_DIR="/tmp/test_photos_$$"
mkdir -p "$TEMP_DIR"

echo "Downloading sample images..."

# Download sample images from Lorem Picsum (free stock photos)
for i in {1..50}; do
    echo "Downloading image $i/50..."
    # Random sizes between 300-800px
    WIDTH=$((300 + RANDOM % 500))
    HEIGHT=$((300 + RANDOM % 500))
    curl -s -L "https://picsum.photos/$WIDTH/$HEIGHT?random=$i" -o "$TEMP_DIR/photo_$i.jpg"
done

echo "Opening Photos app in simulator..."
# Open Photos app
xcrun simctl openurl booted photos-redirect://

echo "Now drag and drop the folder to the simulator:"
echo "1. Open Finder to: $TEMP_DIR"
echo "2. Select all images (Cmd+A)"
echo "3. Drag them onto the simulator screen"
echo ""
echo "Or open in Finder:"
open "$TEMP_DIR"

echo ""
echo "Files will be in: $TEMP_DIR"
echo "Delete when done with: rm -rf $TEMP_DIR"