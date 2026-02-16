import { Box, Typography, Card, CardContent } from '@mui/material'
export default function DocumentsPage() {
  return (
    <Box>
      <Typography variant="h4" fontWeight="bold" mb={3}>Documents</Typography>
      <Card>
        <CardContent>
          <Typography>Document management - Folder tree, Google Docs editor, version history coming soon...</Typography>
        </CardContent>
      </Card>
    </Box>
  )
}
