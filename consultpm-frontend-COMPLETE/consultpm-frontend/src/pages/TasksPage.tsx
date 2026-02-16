import { Box, Typography, Card, CardContent, Grid, Chip } from '@mui/material'
export default function TasksPage() {
  return (
    <Box>
      <Typography variant="h4" fontWeight="bold" mb={3}>Tasks</Typography>
      <Card>
        <CardContent>
          <Typography>Task management interface - Kanban board, list view, decision trees coming soon...</Typography>
        </CardContent>
      </Card>
    </Box>
  )
}
